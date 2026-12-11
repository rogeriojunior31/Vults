// Era V. The Chrome Cyborg's own clips. Who he is, in every clip: precise and a little stiff (every move
// goes in hard steps, no easing, and lands on a hold); his feelings show as power, never on a face: the
// optic is his voice (cyan at work, red on alert, green when done, magenta when he glitches, dark when he
// powers down), the reactor in his chest beats with him, the cannon's vents heat up with his temper. The
// arm cannon unfolds only to be used (action, idle, search, threat, stumble, run, fly); every other clip
// has it folded back into a hand ("bare", techno.js), and the clips that speak to you turn him
// three-quarters to you ("front"). His crew are the bots that drop out of a hatch in his chest, a
// little workshop: Skitter, a spider-bot who welds; Rover, on tank treads, who ferries power cells;
// Crane, a jointed arm on a base who loads them.
{
  const NAME = "Chrome Cyborg";
  const { CY, CY2, CYD, DEEP, MAG, RED, GREEN, WHITE, INK, SPARK, AMBER, P, bang, bits, check, battery, ask } = TK;
  const STEEL = "#b0bacb", STEEL2 = "#e4ecf6", SMOKE = "#7a8496", COP = "#3a6aff";
  // The arm cannon (its barrel; the vents share a letter with the knee lights): the page checks it is the same in every frame.
  WEAPONS[NAME] = { name: "arm cannon", chars: "K", cols: [20, 29], pivot: [21, 15], angle: -90 };

  // His arms: a jointed limb (the darker chrome, 3 px) and a slate hand; `up` shows the palm. A drawn
  // arm takes the drawn one's place (the right one takes the cannon with it).
  const arm = (sx, sy, drop) => (x, y, up) => ({ drop, draw: [["sleeve", sx, sy, x, y, "chromeD", null, 1], ["glove", x, y, "slate", up]] });
  const LH = arm(5, 12, { chars: "aJXh", rows: [12, 21], cols: [5, 6] });
  const RH = arm(19, 12, [{ chars: "AJKe", rows: [10, 17], cols: [17, 29] }, { chars: "aJXh", rows: [13, 21], cols: [18, 20] }]);
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const RESTL = [5, 20], RESTR = [19, 20];
  const TAP = { rows: [27, 35], cols: [13, 18], dy: -2 };
  const OPTIC = (c) => ({ recolor: { E: c } });
  const CORE = (o, w = o) => ({ recolor: { O: o, W: w } });
  // Two of these in one frame would spread one recolor over the other: rc() merges them.
  const rc = (...r) => ({ recolor: Object.assign({}, ...r.map((x) => x.recolor)) });
  const VENTS = (n) => ({ recolor: { e: [CYD, CY, CY2, "#ffffff"][n] } });
  // A solid beam: two dotted trails a px apart fill each other in.
  const beam = (x0, x1, y, c = CY2) => [["trail", x0, y, x1, y, c], ["trail", x0 + 1, y, x1, y, c], ["trail", x0, y - 1, x1, y - 1, CYD], ["trail", x0 + 1, y + 1, x1, y + 1, CYD]];
  // A straight line of px, for a beam that has to be solid at any angle.
  const line = (x0, y0, x1, y1, c) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1, d = []; for (let i = 0; i <= n; i++) d.push(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n)); return ["dots", c, ...d]; };

  // A key pose: { view, lh, rh: [x, y, up], ...any frame field }. He has no in-betweens: a pose snaps
  // to the next with at most one step, so he reads as a machine.
  const F = ({ view, lh, rh, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, rest);
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    if (typeof p === "number" || typeof q === "number") return Math.round((p ?? 0) + ((q ?? 0) - (p ?? 0)) * t);
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const step = (a, b) => F({ view: a.view, lh: a.lh || b.lh ? mix(a.lh, b.lh, 0.5, RESTL) : undefined, rh: a.rh || b.rh ? mix(a.rh, b.rh, 0.5, RESTR) : undefined,
    head: mix(a.head, b.head, 0.5, [0, 0]), ms: 70 });
  const keys = (loop, ks) => {
    const out = [];
    ks.forEach((k, i) => {
      const prev = i ? ks[i - 1] : loop ? ks.at(-1) : null;
      if (prev && k.in) out.push(step(prev, k));
      const { in: _n, ...pose } = k;
      out.push(F(pose));
    });
    return { loop, frames: out };
  };

  // Attack: the vents charge one by one, the cannon fires a beam clean across, and the arm vents steam.
  ACTIONS[NAME] = [
    { gear: [0, -1], ...rc(VENTS(0), OPTIC(RED)), ms: 140 },
    { gear: [0, -1], ...rc(VENTS(1), OPTIC(RED)), vfx: [["ring", 29, 15, 1, 1, CY, false]], ms: 120 },
    { gear: [0, -1], ...rc(VENTS(2), OPTIC(RED)), vfx: [["ring", 29, 15, 2, 2, CY2, false]], lamp: { x: 29, y: 15, r: 6, c: CY }, ms: 120 },
    { gear: [-1, 0], ...VENTS(3), vfx: beam(30, 46, 15), lamp: { x: 34, y: 15, r: 12, c: CY }, ms: 70 },
    { gear: [-1, 0], ...VENTS(3), vfx: beam(30, 62, 15), lamp: { x: 46, y: 15, r: 14, c: CY }, ms: 90 },
    { gear: [-1, 0], ...VENTS(2), vfx: [...beam(38, 62, 15), ["burst", 60, 15, 4, CY]], ms: 90 },
    { ...VENTS(1), vfx: [["trail", 46, 15, 62, 15, CYD], ["dots", CY2, 58, 12, 61, 18, 56, 17]], ms: 100 },
    { ...VENTS(0), vfx: [["dots", SMOKE, 22, 13, 24, 12, 23, 11, 28, 13]], ms: 200 },
    { vfx: [["dots", SMOKE, 23, 10, 25, 9, 29, 11, 24, 8]], ms: 220 },
    { blink: 1, ms: 160 }, { ms: 260 },
  ];

  // Running: the free fist pumps forward, the reactor bright.
  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 12] }, front: { rows: [27, 35], cols: [13, 20] }, top: 22, dust: [8, 17], extra: P(LH(10, 16), CORE(CY2, "#ffffff")) };

  // Done: the reactor flares, a ring goes out of his chest, one fist goes up in a hard step and a green
  // check lights over his head, the optic green.
  DONE[NAME] = keys(false, [
    { view: BARE, ...CORE(CY2, "#ffffff"), ms: 120 },
    { view: BARE, ...CORE("#ffffff"), vfx: [["ring", 12, 13, 4, 4, CY, false]], lamp: { x: 12, y: 13, r: 9, c: CY }, ms: 140 },
    { view: BARE, vfx: [["ring", 12, 13, 7, 7, CYD, true]], ms: 140 },
    { view: BARE, lh: [4, 5], in: 1, vfx: [check(14, -2)], ...OPTIC(GREEN), fx: [["note", 0, -4, GREEN]], ms: 320 },
    { view: BARE, lh: [4, 5], vfx: [check(14, -2, "#b8ffd8")], ...OPTIC(GREEN), ms: 320 },
    { view: BARE, in: 1, ms: 300 },
  ]).frames;

  // Sleep: powered down, arms folded. The optic goes dark, the reactor pulses slow and a low battery
  // shows above him.
  const FOLD = { lh: [16, 17], rh: [9, 17] };
  SLEEP[NAME] = [
    F({ view: BARE, ...FOLD, head: [0, 1], recolor: { E: DEEP, O: CYD, W: CYD }, vfx: battery(20, -5, 1), fx: [["zs", 25, -4, CYD]], ms: 1400 }),
    F({ view: BARE, ...FOLD, head: [0, 1], recolor: { E: DEEP, O: CY, W: CY2 }, vfx: battery(20, -5, 1), fx: [["zs", 25, -4, CYD], ["z", 28, -9, CY]], ms: 1400 }),
    F({ view: BARE, ...FOLD, head: [0, 1], recolor: { E: DEEP, O: CYD, W: CYD }, ms: 700 }),
  ];

  // Approval: turned to you, the optic flashes red and cyan in turn and an alert ring goes out from it.
  APPROVAL[NAME] = [
    F({ view: FRONT, ...OPTIC(RED), vfx: [bang(25, -7, RED)], ms: 200 }),
    F({ view: FRONT, ...OPTIC(CY2), vfx: [bang(25, -7, CY), ["ring", 14, 4, 3, 3, RED, true]], lamp: { x: 14, y: 4, r: 6, c: "#ff6070" }, ms: 200 }),
    F({ view: FRONT, ...OPTIC(RED), vfx: [bang(25, -7, RED), ["ring", 14, 4, 5, 5, RED, true]], ms: 200 }),
    F({ view: FRONT, ...OPTIC(CY2), vfx: [bang(25, -7, CY)], ms: 200 }),
  ];

  // Search: a targeting reticle drifts across, the optic and the cannon tracking it, until it locks.
  const reticle = (x, y, c = CY) => ["dots", c, x, y, x + 1, y, x, y + 1, x + 4, y, x + 3, y, x + 4, y + 1, x, y + 4, x, y + 3, x + 1, y + 4, x + 4, y + 4, x + 3, y + 4, x + 4, y + 3];
  SEARCH[NAME] = [
    { head: [1, 0], ...OPTIC(CY2), vfx: [reticle(31, 8)], ms: 200 },
    { head: [1, -1], gear: [0, -1], ...OPTIC(CY2), vfx: [reticle(33, 2)], ms: 200 },
    { head: [1, 0], ...OPTIC(CY2), vfx: [reticle(34, 12)], ms: 200 },
    { head: [1, 1], gear: [0, 1], ...OPTIC(CY2), vfx: [reticle(32, 22)], ms: 200 },
    { head: [1, 0], ...rc(VENTS(2), OPTIC(RED)), vfx: [reticle(33, 9, RED), ["dots", RED, 35, 11]], fx: [["bang", 18, -6, RED]], ms: 380 },
  ];

  // Fail: a short circuit. Sparks out of the neck, the reactor stutters, the optic goes dark, smoke,
  // and the arms drop dead at his sides.
  FAIL[NAME] = [
    F({ view: BARE, ...CORE(RED), fx: [["spark", 15, 8, SPARK]], ms: 90 }),
    F({ view: BARE, ...CORE(CYD), head: [-1, 0], fx: [["spark", 12, 7, SPARK]], ms: 90 }),
    F({ view: BARE, ...CORE(RED), head: [1, 1], fx: [["spark", 16, 9, SPARK]], ms: 90 }),
    F({ view: BARE, head: [0, 2], recolor: { O: DEEP, W: DEEP, E: DEEP }, vfx: [["dots", SMOKE, 13, 6, 14, 4, 15, 2]], ms: 400 }),
    F({ view: BARE, head: [0, 2], band: 1, recolor: { O: DEEP, W: DEEP, E: DEEP }, vfx: [["dots", SMOKE, 14, 3, 13, 1, 15, -1]], ms: 600 }),
    F({ view: BARE, head: [0, 2], band: 1, recolor: { O: CYD, W: CYD, E: MAG }, ms: 400 }),
  ];

  // Hello: turned to you, a stiff wave, the hand in hard steps, a beep at each.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 120 },
    { view: FRONT, rh: [22, 4, 1], ms: 200 },
    { view: FRONT, rh: [25, 4, 1], fx: [["note", 27, -4, CY]], ms: 200 },
    { view: FRONT, rh: [22, 4, 1], ms: 200 },
    { view: FRONT, rh: [25, 4, 1], fx: [["note", 27, -4, CY]], ms: 200 },
    { view: FRONT, blink: 1, ms: 120 }, { view: FRONT, ms: 400 },
  ]).frames;

  // A loading ring: 8 dots round (x, y), one bright and turning.
  const RING8 = [[0, -3], [2, -2], [3, 0], [2, 2], [0, 3], [-2, 2], [-3, 0], [-2, -2]];
  const loading = (x, y, k) => [["dots", CYD, ...RING8.flatMap(([a, b]) => [x + a, y + b])], ["dots", CY2, x + RING8[k % 8][0], y + RING8[k % 8][1], x + RING8[(k + 7) % 8][0], y + RING8[(k + 7) % 8][1]]];
  const page = (k) => pix(25, 0, ["ccccccc", k ? "cwwwc.c" : "cww.wwc", "ccccccc", k ? "cww.wwc" : "cwwww.c", "ccccccc", k ? "cwwww.c" : "cw.wwwc", "ccccccc"], { c: CYD, w: CY2, ".": DEEP });
  const bars = (h) => h.map((n, i) => ["dots", i % 2 ? CY : CY2, ...Array.from({ length: n }, (_, j) => [27 + i * 2, 6 - j]).flat()]);
  const cell = (x, y) => [["dots", "#9aa4b0", x, y, x + 1, y, x, y + 1, x + 1, y + 1, x, y + 2, x + 1, y + 2], ["dots", GREEN, x, y - 1]];
  const plate = pix(22, 33, ["pppppppppp", "PPPPPPPPPP"], { p: "#5a6272", P: "#3a4050" });
  const CUT = [[23, 33], [24, 33], [25, 33], [26, 33], [27, 33], [28, 33], [29, 33], [30, 33]];
  const grid = (n) => [["dots", CYD, ...[0, 1, 2, 3].flatMap((i) => [0, 1, 2, 3].flatMap((j) => [24 + i * 3, 4 + j * 3]))],
    ["dots", CY2, ...[[24, 13], [27, 10], [27, 7], [30, 4], [33, 4]].slice(0, n).flat()], ...(n > 4 ? [["dots", RED, 33, 3, 32, 4, 34, 4, 33, 5]] : [])];
  const pause = ["dots", AMBER, 12, -6, 12, -5, 12, -4, 12, -3, 15, -6, 15, -5, 15, -4, 15, -3];
  const wrist = (x, y, k) => pix(x, y, ["kkk", k ? "cCc" : "Ccc"], { k: INK, c: CYD, C: CY2 });
  const timer = (n) => [["dots", "#3a4050", ...Array.from({ length: 10 }, (_, i) => [10 + i, -4]).flat()], ["dots", n > 5 ? CY : RED, ...Array.from({ length: n }, (_, i) => [10 + i, -4]).flat()]];
  const siren = (k) => [["dots", k ? RED : COP, 0, 4, 1, 4, 0, 5, 1, 5], ["dots", k ? COP : RED, 28, 4, 29, 4, 28, 5, 29, 5]];
  const meter = (n, c) => [["dots", "#3a4050", ...Array.from({ length: 10 }, (_, i) => [9 + i, -5]).flat()], ["dots", c, ...Array.from({ length: n }, (_, i) => [9 + i, -5]).flat()]];

  // His crew, the bots that come out of the hatch in his chest, each its own body and its own job, all
  // on one line: Skitter, a spider-bot low and wide, welds a seam on a steel plate at his feet; two adds
  // Rover, a box on tank treads with an antenna, who ferries power cells to Skitter; three adds Crane, a
  // tall jointed arm on a base, who lifts the cells out of a crate and loads them on Rover. The subagent
  // clip is Skitter dropping out of the hatch and taking his place; crew1-3 are the line at work.
  const SK = { c: "#7a8496", C: "#b0bacb", O: CY, G: GREEN, l: "#4a5262" };
  const skitter = (x, y, k, eye = CY) => pix(x, y, ["..cccc..", ".cCOCcc.", "cccccccc", k ? "l.l..l.l" : ".l.l.l.l", k ? "l..l.l.." : ".l..l..l"], { ...SK, O: eye });
  const torch = (x, k) => [["dots", k ? "#ffffff" : SPARK, x - 1, 33], ["dots", k ? SPARK : CY2, x - 2, 32, x - 3, 33 - (k ? 1 : 0)]];
  const RV = { b: "#5a6272", B: "#8a94a6", O: CY, a: "#9aa4b0", t: "#2a2e38", T: "#6a7484" };
  const rover = (x, k, load) => [...pix(x, 30, ["......a.", "..bbbba.", ".bBBOBb.", "bbbbbbbb", k ? "tTtTtTtT" : "TtTtTtTt", ".tttttt."], RV), ...(load ? cell(x + 3, 27) : [])];
  const crate = [...pix(52, 32, ["wwwwww", "wNwwNw", "wwwwww", "w....w"], { w: "#5a6272", N: "#3a4050" }), ...cell(53, 30), ...cell(55, 30)];
  // Crane: a base, a shoulder joint, an upper arm to the elbow and a forearm to the gripper.
  const crane = (ex, ey, gx, gy, hold) => [
    ...pix(45, 33, [".BBBBB.", "BBBBBBB", "BBBBBBB"], { B: "#4a5262" }), ["dots", CY, 48, 34],
    line(48, 32, ex, ey, "#8a94a6"), line(49, 32, ex + 1, ey, "#b0bacb"), line(ex, ey, gx, gy, "#b0bacb"),
    ["dots", "#e4ecf6", ex, ey], ["dots", "#525a6a", gx - 1, gy + 1, gx + 1, gy + 1], ...(hold ? cell(gx, gy + 2) : []),
  ];
  const crew = (n, f) => {
    const out = [...plate, ...skitter(24 + (f % 2), 28, f % 2, n > 1 && f === 5 ? GREEN : CY), ...torch(24 + (f % 2), f % 2)];
    if (n === 2) {
      const rx = [46, 46, 43, 39, 35, 31, 35, 40][f];
      out.push(...crate, ...rover(rx, f % 2, f >= 1 && f <= 5));
    }
    if (n === 3) {
      const rx = [38, 38, 38, 36, 33, 31, 33, 36][f];
      const arms = [[52, 24, 54, 28, 0], [49, 22, 50, 22, 1], [43, 23, 41, 25, 1], [47, 22, 46, 22, 0], [47, 22, 46, 22, 0], [52, 24, 54, 28, 0], [52, 24, 54, 28, 0], [52, 24, 54, 28, 0]][f];
      out.push(...crate, ...rover(rx, f % 2, f >= 2 && f <= 5), ...crane(...arms));
    }
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => F({ view: BARE, head: [1, f >= 4 ? 1 : 0],
    ...CORE(f % 2 ? CY2 : CY), blink: f === 3 ? 1 : 0, vfx: crew(n, f), ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: a loading ring turns above his head while the optic dims and brightens, one finger at
    // the side of his head.
    think: { loop: true, frames: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => F({ view: BARE, rh: [19, 6], head: [0, -1], ...OPTIC(k % 2 ? CY : CY2), vfx: loading(14, -5, k), ms: 110 })) },
    // Reading: the optic projects a page in the air in front of him and he scrolls it with a finger.
    read: { loop: true, frames: [
      F({ view: BARE, rh: [24, 10], head: [1, 0], vfx: [...page(0), ["trail", 21, 4, 25, 3, CYD]], ms: 500 }),
      F({ view: BARE, rh: [24, 8], head: [1, 0], vfx: [...page(1), ["trail", 21, 4, 25, 3, CYD]], ms: 500 }),
      F({ view: BARE, rh: [24, 8], head: [1, 0], blink: 1, vfx: page(1), ms: 140 }),
    ] },
    // Asking: a "?" printed out in dots, one at a time, and a tilt of the head in one hard step.
    question: { loop: true, frames: [3, 5, 8, 8].map((n, k) => F({ view: BARE, head: k > 1 ? [1, -1] : [1, 0], vfx: [["dots", CY, ...ask(26, -8).slice(2, 2 + n * 2)]], ...(k === 3 ? { blink: 1 } : {}), ms: k === 3 ? 500 : 180 })) },
    // Listening: turned to you, the antenna on his head pulses as it picks up the signal, a hand at it.
    listen: { loop: true, frames: [
      F({ view: FRONT, lh: [7, 2], vfx: [["arc", 9, 0, 3, 200, 340, CY, 1]], recolor: { e: CY2 }, ms: 220 }),
      F({ view: FRONT, lh: [7, 2], vfx: [["arc", 9, 0, 5, 200, 340, CYD, 1]], ms: 220 }),
      F({ view: FRONT, lh: [7, 2], head: [0, 1], recolor: { e: CY2 }, ms: 300 }),
      F({ view: FRONT, lh: [7, 2], head: [0, 1], blink: 1, ms: 140 }),
    ] },
    // Speaking: turned to you, his voice as a waveform beside him, the optic beating with it.
    speak: { loop: true, frames: [[2, 4, 3], [4, 2, 5], [1, 5, 2], [3, 3, 4], [0, 0, 0]].map((h, k) => F({ view: FRONT, ...OPTIC(k % 2 ? CY2 : CY), vfx: bars(h), ms: k === 4 ? 260 : 130 })) },
    // Dancing: the robot. Arms in right angles, ticking from pose to pose, the head the other way.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE,
      lh: [[4, 9], [6, 16], [4, 14], [6, 16]][k], rh: [[22, 16], [21, 9], [22, 16], [23, 14]][k],
      head: [[1, 0], [0, -1], [-1, 0], [0, 1]][k], dx: [0, 1, 0, -1][k],
      ...CORE(k % 2 ? CY2 : CY), fx: k === 1 ? [["note", 25, -6, CY]] : [], ms: 200 })) },
    // Swallowing (a dropped file): he plugs a power cell into the reactor and it charges up.
    swallow: keys(false, [
      { view: BARE, rh: [17, 18], vfx: cell(17, 16), ms: 260 },
      { view: BARE, rh: [13, 15], vfx: cell(12, 13), ...CORE(CY2), ms: 200 },
      { view: BARE, rh: [13, 15], ...CORE("#ffffff"), vfx: [["ring", 12, 13, 3, 3, CY, false]], lamp: { x: 12, y: 13, r: 8, c: CY }, ms: 260 },
      { view: BARE, ...CORE("#ffffff"), vfx: battery(20, -5, 3), in: 1, ms: 300 },
      { view: BARE, ...rc(CORE(CY2), OPTIC(CY2)), vfx: battery(20, -5, 3), ms: 400 },
    ]),
    // Preening: he polishes the chrome half of his skull until it gleams.
    preen: keys(false, [
      { view: BARE, lh: [9, 2], head: [0, 1], ms: 160 },
      { view: BARE, lh: [12, 1], head: [0, 1], ms: 140 },
      { view: BARE, lh: [9, 2], head: [0, 1], ms: 140 },
      { view: BARE, lh: [12, 1], head: [0, 1], ms: 140 },
      { view: BARE, fx: [["star", 11, 0, WHITE], ["star", 15, -2, STEEL2]], ms: 300 },
      { view: BARE, ms: 400 },
    ]),
    // Startled: the optic flares white, he jumps with both hands up, the antenna sparks and the screen
    // glitches magenta.
    startle: { loop: false, frames: [
      F({ view: BARE, lh: [4, 8, 1], rh: [22, 8, 1], dy: -2, ...OPTIC("#ffffff"), fx: [["spark", 9, -2, SPARK]], vfx: [bang(24, -8, MAG)], ms: 110 }),
      F({ view: BARE, lh: [4, 8, 1], rh: [22, 8, 1], dy: -1, ...OPTIC(MAG), vfx: [bang(25, -8, MAG), ["dots", MAG, 22, 6, 26, 2]], ms: 120 }),
      F({ view: BARE, ...OPTIC(CY2), vfx: [bang(24, -8, CY)], ms: 160 }),
      F({ view: BARE, blink: 1, ms: 120 }), F({ view: BARE, ms: 400 }),
    ] },
    // Basking: solar charging. Both palms up to the light, the battery fills, his optic shut.
    sun: { loop: true, frames: [1, 2, 3, 3].map((n, k) => F({ view: BARE, lh: [4, 10, 1], rh: [22, 10, 1],
      head: [0, -1], blink: 1, fx: k % 2 ? [["star", 11, 0, WHITE]] : [], vfx: [...battery(20, -5, n), ["dots", SPARK, 6, -6, 9, -4, 12, -6]],
      lamp: { x: 12, y: -2, r: 12, c: "#ffe08a" }, ms: 500 })) },
    // Threatening: the cannon up and charged, vents white, the optic red and steady.
    threat: { loop: true, frames: [
      { gear: [0, -1], ...rc(VENTS(3), OPTIC(RED)), ms: 300 },
      { gear: [0, -1], ...rc(VENTS(2), OPTIC(RED)), vfx: [["ring", 29, 14, 2, 2, CY, true]], fx: [["vein", 22, -7, RED]], ms: 160 },
      { gear: [0, -1], ...rc(VENTS(3), OPTIC(RED)), vfx: [["ring", 29, 14, 3, 3, CYD, true]], lamp: { x: 29, y: 14, r: 6, c: CY }, ms: 160 },
      { gear: [0, -1], ...rc(VENTS(2), OPTIC("#ff9aa4")), ms: 300 },
    ] },
    // Gaping: the jaw piston opens on a cyan glow inside.
    gape: { loop: true, frames: [
      F({ view: BARE, head: [0, -1], blink: 1, ms: 300 }),
      F({ view: BARE, head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [20, 26], dy: 1 }], vfx: [["dots", CYD, 21, 6, 22, 6, 23, 6], ["dots", CY, 24, 6]], ms: 500 }),
      F({ view: BARE, blink: 1, ms: 160 }), F({ view: BARE, ms: 500 }),
    ] },
    // Taking off: thrusters in the pistons.
    fly: { loop: true, frames: TK.rise([10, 16]).map((f) => P(CORE(CY2, "#ffffff"), f)) },
    // Editing: a fine beam from a fingertip engraves a line on a steel plate at his feet.
    edit: { loop: true, frames: [2, 4, 6, 8].map((n, k) => F({ view: BARE, rh: [22, 18], head: [1, 1],
      vfx: [...plate, ["dots", CY2, ...CUT.slice(0, n).flat()], line(23, 19, CUT[n - 1][0], CUT[n - 1][1] - 1, CY), ["dots", "#ffffff", CUT[n - 1][0], CUT[n - 1][1]]],
      lamp: { x: CUT[n - 1][0], y: 33, r: 5, c: CY }, ...(k === 3 ? OPTIC(GREEN) : {}), ms: 200 })) },
    // Planning: a holo grid projected off his open palm, the route plotted point by point, the target last.
    plan: { loop: true, frames: [1, 2, 3, 4, 5, 5].map((n, k) => F({ view: BARE, rh: [22, 15, 1], head: [1, 1], blink: k === 5 ? 1 : 0,
      vfx: [...grid(n), line(22, 14, 24, 13, CYD)], ms: k === 4 ? 420 : 260 })) },
    // A helper sent: the reactor flares, the hatch in his chest opens and Skitter drops out, lands,
    // scuttles over to the plate and starts to weld. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, ...CORE("#ffffff"), vfx: [["dots", INK, 10, 12, 14, 12, 10, 15, 14, 15]], lamp: { x: 12, y: 13, r: 7, c: CY }, ms: 240 }),
      F({ view: BARE, ...CORE(CYD), head: [0, 1], vfx: [...plate, ...skitter(8, 15, 0)], ms: 140 }),
      F({ view: BARE, head: [0, 1], vfx: [...plate, ...skitter(9, 23, 1)], ms: 110 }),
      F({ view: BARE, head: [1, 1], vfx: [...plate, ...skitter(10, 28, 0), ["dots", SMOKE, 9, 33, 17, 33]], ms: 160 }),
      F({ view: BARE, head: [1, 1], vfx: [...plate, ...skitter(16, 28, 1)], ms: 120 }),
      F({ view: BARE, head: [1, 1], vfx: [...plate, ...skitter(21, 28, 0)], ms: 120 }),
      F({ view: BARE, head: [1, 1], vfx: [...plate, ...skitter(24, 28, 1), ...torch(24, 1)], ms: 200 }),
      F({ view: BARE, head: [1, 1], ...OPTIC(GREEN), vfx: [...plate, ...skitter(25, 28, 0), ...torch(25, 0)], ms: 400 }),
    ] },
    // The web: an uplink. The antenna beams up to a satellite and packets of data come back down.
    web: { loop: true, frames: [
      F({ view: BARE, recolor: { e: CY2 }, vfx: [...pix(26, -8, ["c.c", "ccc", "c.c"], { c: "#9aa4b0" })], ms: 200 }),
      F({ view: BARE, recolor: { e: CY2 }, vfx: [...pix(26, -8, ["c.c", "ccc", "c.c"], { c: "#9aa4b0" }), ...bits(10, -1, 26, -6)], ms: 160 }),
      F({ view: BARE, vfx: [...pix(26, -8, ["c.c", "cCc", "c.c"], { c: "#9aa4b0", C: CY2 }), ...bits(10, -1, 26, -6, 1)], ms: 160 }),
      F({ view: BARE, recolor: { e: CY2 }, vfx: [...pix(26, -8, ["c.c", "cCc", "c.c"], { c: "#9aa4b0", C: CY2 }), ["dots", GREEN, 24, -3, 20, -1, 16, 1]], ms: 160 }),
      F({ view: BARE, ...OPTIC(CY2), vfx: [["dots", GREEN, 13, 2, 11, 0]], fx: [["star", 28, -4, CY2]], ms: 300 }),
      F({ view: BARE, blink: 1, ms: 200 }),
    ] },

    // Context nearly full: memory almost full. Turned to you, a meter over his head creeps into the red,
    // the optic goes amber, the vents in his shoulders steam and the head sags a step at a time.
    heavy: { loop: true, frames: [7, 8, 9, 9].map((n, k) => F({ view: FRONT, head: [0, k >= 2 ? 1 : 0], band: k >= 2 ? 1 : 0, ...rc(OPTIC(AMBER), CORE(k % 2 ? CYD : CY)),
      vfx: [...meter(n, n >= 9 ? RED : AMBER), ["dots", SMOKE, 4, 8 - k, 20, 7 - k]], ms: k === 3 ? 600 : 400 })) },
    // A tool failed and the job goes on: the cannon's vents flicker red and it jams; he hits it once with
    // the heel of his free hand, the optic reboots and the vents come back cyan.
    stumble: { loop: false, frames: [
      { gear: [0, -1], ...VENTS(1), ms: 160 },
      { gear: [0, -1], recolor: { e: RED }, fx: [["spark", 26, 12, SPARK]], ms: 120 },
      { gear: [0, -1], recolor: { e: CYD, E: RED }, ms: 200 },
      P(LH(18, 13), { gear: [0, -1], recolor: { e: RED }, ms: 100 }),
      P(LH(20, 15), { gear: [0, 0], fx: [["bang", 6, -6, CY2]], vfx: [["dots", WHITE, 21, 13, 23, 12]], ...OPTIC(DEEP), ms: 110 }),
      { gear: [0, -1], ...OPTIC(MAG), ms: 90 }, { gear: [0, -1], ...OPTIC(DEEP), ms: 90 },
      { gear: [0, -1], ...rc(VENTS(2), OPTIC(CY2)), ms: 300 },
      { head: [1, 0], ms: 400 },
    ] },
    // Before he sleeps: a stiff stretch, both arms straight up in one step, the jaw piston open, then the
    // arms fold and the optic dims to dark.
    yawn: keys(false, [
      { view: BARE, ms: 160 },
      { view: BARE, lh: [6, 2], rh: [20, 2], head: [0, -1], in: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [20, 26], dy: 1 }], vfx: [["dots", CYD, 21, 6, 22, 6, 23, 6]], ms: 600 },
      { view: BARE, lh: [6, 2], rh: [20, 2], head: [0, -1], ...OPTIC(CYD), vfx: battery(20, -5, 1), ms: 300 },
      { view: BARE, ...FOLD, in: 1, ...OPTIC(CYD), ms: 300 },
      { view: BARE, ...FOLD, head: [0, 1], ...rc(OPTIC(DEEP), CORE(CYD)), ms: 900 },
    ]),
    // The user stopped him: turned to you, he halts mid-move, both palms open; a pause sign over him,
    // the optic amber, one nod: acknowledged.
    stopped: keys(false, [
      { view: FRONT, ms: 100 },
      { view: FRONT, lh: [4, 13, 1], rh: [22, 13, 1], ...OPTIC(AMBER), vfx: [pause], ms: 400 },
      { view: FRONT, lh: [4, 13, 1], rh: [22, 13, 1], ...OPTIC(AMBER), head: [0, 1], vfx: [pause], ms: 220 },
      { view: FRONT, lh: [4, 13, 1], rh: [22, 13, 1], ...OPTIC(AMBER), vfx: [pause], ms: 400 },
      { view: FRONT, in: 1, ...rc(OPTIC(CYD), CORE(CYD)), ms: 700 },
    ]),
    // Out of turns until the plan resets: arm up, he reads the clock on his wrist display, again and
    // again, a loading ring turning, one boot tapping.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, lh: [12, 15], head: [0, 1],
      legs: k % 2 ? [TAP] : [], vfx: [...wrist(11, 13, k % 2), ...loading(14, -5, k)], blink: k === 5 ? 1 : 0, ms: 260 })) },
    // The checks passed: turned to you, both fists up in one step, the reactor flaring, green bits rain
    // over him and the check lights.
    celebrate: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [4, 4], rh: [22, 4], in: 1, ...rc(OPTIC(GREEN), CORE("#ffffff")), vfx: [check(13, -3)], lamp: { x: 12, y: 13, r: 9, c: CY }, ms: 200 },
      { view: FRONT, lh: [4, 3], rh: [22, 3], ...OPTIC(GREEN), vfx: [check(13, -3, "#b8ffd8"), ...bits(2, -2, 26, -4), ["ring", 12, 13, 6, 6, CY, true]], ms: 200 },
      { view: FRONT, lh: [4, 4], rh: [22, 4], ...OPTIC(GREEN), vfx: [check(13, -3), ["dots", GREEN, 3, 6, 24, 4, 7, 1, 19, -1], ["dots", CY2, 1, 12, 26, 10]], fx: [["note", 25, -8, GREEN]], ms: 260 },
      { view: FRONT, lh: [4, 3], rh: [22, 3], ...OPTIC(GREEN), vfx: [["dots", GREEN, 2, 18, 25, 16, 5, 10, 22, 9]], ms: 260 },
      { view: FRONT, in: 1, ...OPTIC(CY2), ms: 400 },
    ]),
    // The checks failed: sirens. His optic picks them up and cycles red and blue, and he puts both
    // hands up, stiff, palms out: compliant.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, ...(k ? { lh: [4, 4, 1], rh: [22, 4, 1] } : {}),
      ...rc(OPTIC(k % 2 ? COP : RED), CORE(k % 2 ? CYD : DEEP)),
      vfx: siren(k % 2), fx: k === 0 ? [["bang", 12, -8, RED]] : [], ms: 200 })) },
    // An answer about to run out of time: turned to you, he points at the timer over his head, its bar
    // running down into the red, the optic flashing.
    hurry: { loop: true, frames: [8, 6, 4, 2].map((n, k) => F({ view: FRONT, rh: [20, 2], ...OPTIC(k % 2 ? RED : CY2),
      legs: k % 2 ? [TAP] : [], vfx: [...timer(n), bang(24, -8, k % 2 ? RED : CY)], ms: 220 })) },
    // The bots at work beside him: Skitter, then Rover, then Crane.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  // His wings. Under the chrome he is still an Indian vulture: long brown wings folded at his sides,
  // their pale edges showing. Here they open, drawn under him (under: a picture beneath the body), and
  // like everything else on him they move in hard steps, folded, half, full, with no easing. The bone
  // of each wing has been rebuilt in chrome: a steel strut on the leading edge, a cyan node at the wrist.
  // Sunning, as the real bird does, is solar charging: the feathers light up cell by cell.
  const WINGC = { W: "#33251a", Y: "#4a3626", y: "#6e553c", v: "#8e7356", c: "#9aa4b0", C: "#e4ecf6", O: CY };
  // A wing as rows: the leading edge rises from the root (w-1, root) to the wrist (0, 0); below the
  // root the primaries hang, ragged at the tips.
  const wingRows = (w, h, root) => Array.from({ length: h }, (_, y) => {
    const r = y <= root ? Math.round((y / root) * (w - 1)) : Math.max(1, w - 1 - Math.round(((y - root) * (w - 1)) / (h - root)));
    return Array.from({ length: w }, (_, x) => {
      if (x > r) return ".";
      if (y >= h - 3 && (x + y) % 2) return ".";
      const d = r - x;
      if (y === 0 && d === 0) return "O";
      if (y <= root && d === 0) return y % 3 ? "c" : "C";
      if (y <= root + 1 && d <= 2) return d === 1 ? "v" : "y";
      return x % 2 ? "Y" : "W";
    }).join("");
  });
  const flip = (rows) => rows.map((r) => [...r].reverse().join(""));
  // Both wings out: open 2 is spread to the full, 1 half (mantled). In profile (side) the far wing sits
  // three rows lower, so it opens under the bill and never behind it. lit 1-3 lights the feathers.
  const WF = (open, side = 0, lit = 0) => {
    const pal = lit ? { ...WINGC, Y: ["", "#1a5a6a", CYD, CY][lit] } : WINGC;
    const rows = open > 1 ? wingRows(11, 26, 9) : wingRows(8, 20, 7);
    const x0 = open > 1 ? -2 : 0, y0 = open > 1 ? 1 : 4;
    return [...pix(x0, y0, rows, pal), ...pix(21, y0 + (side ? 3 : 0), flip(rows), pal)];
  };
  // One wing, the near one on the left, lifted to wave.
  const WL = (open) => pix(open > 1 ? -2 : 0, open > 1 ? 1 : 4, open > 1 ? wingRows(11, 26, 9) : wingRows(8, 20, 7), WINGC);
  // Spread wings take the place of the folded ones.
  const FOLDED = { chars: "wum" }, FOLDEDL = { chars: "wum", cols: [0, 4] };
  const wing = (f, under, drop = FOLDED) => ({ ...f, drop: [...[].concat(f.drop ?? []), drop], under: [...(f.under ?? []), ...under] });
  // A shrug: the folded wings lift a step and settle.
  const shrug = (dy) => [{ chars: "wum", rows: [9, 27], cols: [0, 4], dy }, { chars: "wum", rows: [9, 27], cols: [19, 25], dy }];

  // Idle: now and then he shrugs his folded wings, two hard steps up and down, the pale edges catching
  // the light.
  IDLE[NAME].splice(-2, 0,
    { moves: shrug(-1), ms: 120 }, { moves: shrug(-2), band: -1, ms: 160 }, { moves: shrug(-1), ms: 100 },
    { ms: 200 }, { moves: shrug(-1), ms: 90 }, { ms: 300 });

  // Attack: as the beam fires the wings snap half open behind him to brace against the recoil, and
  // fold again as it fades.
  ACTIONS[NAME] = ACTIONS[NAME].map((f, i) => (i >= 3 && i <= 5 ? wing(f, WF(1, 1)) : f));

  // Done: the wings come up with the fist, half open, then full, then fold back in two steps.
  DONE[NAME] = DONE[NAME].map((f, i) => (i === 3 || i === 6 ? wing(f, WF(1, 1)) : i === 4 || i === 5 ? wing(f, WF(2, 1)) : f));

  // Hello: turned to you, he waves the hand and the near wing with it, in turn.
  HELLO[NAME] = HELLO[NAME].map((f, i) => (i >= 1 && i <= 7 ? wing(f, WL(i % 2 ? 2 : 1), FOLDEDL) : f));

  Object.assign(UNIQUE[NAME], {
    // Basking: both wings spread wide to the sun, as the real bird does after a cold night, and the
    // feathers are his solar cells: they light up cyan as the battery over him fills.
    sun: { loop: true, frames: UNIQUE[NAME].sun.frames.map((f, k) => wing(f, WF(2, 1, [1, 2, 3, 3][k]))) },
    // Threatening: the wings mantled half open behind the raised cannon.
    threat: { loop: true, frames: UNIQUE[NAME].threat.frames.map((f) => wing(f, WF(1, 1))) },
    // Startled: the wings jerk half open as he jumps.
    startle: { loop: false, frames: UNIQUE[NAME].startle.frames.map((f, i) => (i < 2 ? wing(f, WF(1, 1)) : f)) },
    // The checks passed: both wings spread full behind the raised fists.
    celebrate: { loop: false, frames: UNIQUE[NAME].celebrate.frames.map((f, i) => (i === 1 || i === 6 ? wing(f, WF(1)) : i >= 2 && i <= 5 ? wing(f, WF(2)) : f)) },
    // Preening: after the skull he opens the near wing and polishes its chrome strut from the root to
    // the wrist, until the node there gleams; then the wing folds in two steps.
    preen: { loop: false, frames: [...UNIQUE[NAME].preen.frames.slice(0, -1),
      wing(F({ view: BARE, lh: [6, 9], head: [-1, 0], ms: 160 }), WL(2), FOLDEDL),
      wing(F({ view: BARE, lh: [3, 5], head: [-1, 0], ms: 160 }), WL(2), FOLDEDL),
      wing(F({ view: BARE, lh: [0, 2], head: [-1, 0], ms: 160 }), WL(2), FOLDEDL),
      wing(F({ view: BARE, head: [-1, 0], fx: [["star", -2, -1, WHITE]], ms: 300 }), WL(2), FOLDEDL),
      wing(F({ view: BARE, ms: 120 }), WL(1), FOLDEDL),
      UNIQUE[NAME].preen.frames.at(-1)] },
    // Taking off: the thrusters light and the wings beat, half, full, half, as he lifts.
    fly: { ...UNIQUE[NAME].fly, frames: UNIQUE[NAME].fly.frames.map((f, i) => (i ? wing(f, WF(i % 2 ? 2 : 1, 1)) : f)) },
  });

  BIRDS[NAME] = TK.bird("gyps-indicus");
  HEADS[NAME] = { rows: [
    "..e......", ".ppss....", "pprsooo..", "ppsoEonbb", ".psssbbbB", "...RHR...",
  ], pal: { e: CY, p: STEEL, r: "#f4f8fc", s: "#3a3240", o: "#2a2430", n: "#7a6c7c", E: CY, b: "#cdb58e", B: "#8a7050", R: "#e6e6ec", H: "#e6e6ec" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
