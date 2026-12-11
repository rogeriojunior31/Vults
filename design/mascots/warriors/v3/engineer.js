// Era V. The Gear Engineer's own clips. Who he is, in every clip: a welder, steady and practical, a
// little gruff and proud of his tools. He does things with his hands, never in a hurry; the cyan lens
// of the welding mask on his head says what he feels (bright at work, amber for a hazard, dark when he
// rests), the tester on his apron checks everything, the mask snaps down for anything hot, and lunch
// is sacred. The big
// spanner comes out only to be used (action, idle, threat, dance, fail, stumble, run, fly); every other
// clip has it put down ("bare", techno.js), and the clips that speak to you turn him three-quarters to
// you under the mask ("front"). His crew is a site gang of critters he runs off a clipboard: Chip, a
// beaver in a hard hat, saws planks on a sawhorse; Digger, a mole, pops out of a trench throwing dirt;
// Honk, a goose in a hi-vis vest, works the STOP / SLOW sign.
{
  const NAME = "Gear Engineer";
  const { CY, CY2, CYD, MAG, RED, GREEN, WHITE, INK, AMBER, SPARK, P, bang } = TK;
  const IRON = "#8a8a96", BLUE = "#2e4a7a", BLUEL = "#9ab4e0", BREAD = "#e0b070", LEAF = "#5aa040", STEAM = "#c8ccd4";
  const GLOVE = "#bc9466", WOOD = "#b07a40", WOODD = "#7a5028", COP = "#3a6aff";
  // The spanner: the page checks it is the same in every frame that shows it.
  WEAPONS[NAME] = { name: "big spanner", chars: "W", cols: [19, 26], pivot: [21, 14], angle: -90 };

  // His arms: a coverall sleeve (3 px) and a welder's gauntlet; `up` shows the palm. A drawn arm takes the
  // hanging one's place (the far one takes the spanner with it).
  const arm = (sx, sy, drop) => (x, y, up) => ({ drop, draw: [["sleeve", sx, sy, x, y, "coverallS", null, 1], ["glove", x, y, "griffon", up]] });
  const LH = arm(7, 10, { chars: "cAG", rows: [9, 20], cols: [6, 8] });
  const RH = arm(18, 10, { chars: "aAGHW", rows: [9, 27], cols: [18, 26] });
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const RESTL = [7, 19], RESTR = [19, 19];
  const TAP = { rows: [27, 35], cols: [13, 20], dy: -1 };

  // The mask snapped down over his face; HAT moves it on his head (tipped, lifted, thrown); LAMP is its
  // lens, which glows with what he feels.
  const DOWN = { moves: [{ chars: "oMgz", rows: [1, 4], cols: [8, 19], dy: 3, to: "f" }] };
  const HAT = (dy, dx = 0) => ({ moves: [{ chars: "oMgz", rows: [1, 4], cols: [8, 19], dx, dy, ...(dy > 0 ? {} : { to: "f" }) }] });
  const LAMP = (c) => ({ recolor: { g: c } });
  const TESTER = (c) => ({ recolor: { e: c } });
  const rc = (...r) => ({ recolor: Object.assign({}, ...r.map((x) => x.recolor)) });
  const bolt = (x, y) => ["dots", IRON, x, y, x + 1, y, x, y + 1, x + 1, y + 1];

  // A key pose: { view, lh, rh: [x, y, up], ...any frame field }.
  const F = ({ view, lh, rh, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, rest);
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const step = (a, b) => F({ view: a.view, lh: a.lh || b.lh ? mix(a.lh, b.lh, 0.5, RESTL) : undefined, rh: a.rh || b.rh ? mix(a.rh, b.rh, 0.5, RESTR) : undefined, ms: 80 });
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

  // Running: one hand holding the mask on.
  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 12] }, front: { rows: [27, 35], cols: [13, 20] }, top: 22, dust: [7, 17], extra: LH(11, 2) };

  // Done: he taps the tester on his apron, it goes green, and a slow thumbs up.
  const thumb = (x, y) => ["dots", GLOVE, x, y - 1, x, y - 2];
  DONE[NAME] = keys(false, [
    { view: BARE, rh: [15, 19], ms: 200 },
    { view: BARE, rh: [15, 19], ...TESTER(WHITE), ms: 120 },
    { view: BARE, rh: [15, 19], ...TESTER(GREEN), lamp: { x: 15, y: 19, r: 5, c: GREEN }, ms: 260 },
    { view: BARE, rh: [21, 8], in: 1, ...TESTER(GREEN), vfx: [thumb(21, 8)], fx: [["star", 24, 2, GREEN]], ms: 420 },
    { view: BARE, rh: [21, 8], ...TESTER(GREEN), vfx: [thumb(21, 8)], blink: 1, ms: 160 },
    { view: BARE, in: 1, ...TESTER(GREEN), ms: 300 },
  ]).frames;

  // Sleep: arms folded, the mask tipped down over his eyes, the lens dark.
  const FOLD = { lh: [15, 14], rh: [10, 14] };
  const OFF = "#16404c";
  SLEEP[NAME] = [
    F({ view: BARE, ...FOLD, ...HAT(1), ...LAMP(OFF), band: 1, fx: [["zs", 23, -3]], ms: 1400 }),
    F({ view: BARE, ...FOLD, ...HAT(1), ...LAMP(OFF), band: 1, fx: [["zs", 23, -3], ["z", 26, -8]], ms: 1400 }),
    F({ view: BARE, ...FOLD, ...HAT(1), ...LAMP(OFF), ms: 700 }),
  ];

  // Approval: turned to you, he holds out a clipboard to sign, the lens flashing hazard amber.
  const board = (x, y, k) => pix(x, y, ["bbbbbb", "bwwwwb", "bwiiwb", "bwwwwb", k ? "brwwwb" : "bwiiwb", "bbbbbb"], { b: WOOD, w: "#f0ece0", i: "#5a6472", r: RED });
  APPROVAL[NAME] = [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [19, 15], ...LAMP(k % 2 ? "#6a4a20" : AMBER), vfx: [...board(19, 10, k % 2), bang(24, -7, k % 2 ? "#a06a20" : AMBER)],
    ...(k % 2 ? {} : { lamp: { x: 13, y: 3, r: 8, c: "#ffa030" } }), blink: k === 3 ? 1 : 0, ms: k === 3 ? 160 : 220 }));

  // Search: a hand at the mask, the lens throwing a cyan beam across the dark in front of him.
  const ray = (y) => [["trail", 17, 3, 34, y, CY2], ["trail", 18, 3, 34, y + 2, CYD]];
  SEARCH[NAME] = [-4, 4, 14, 24].map((y, k) => F({ view: BARE, lh: [11, 3], ...LAMP(CY2), head: [1, k - 1], vfx: ray(y), lamp: { x: 30, y: y + 2, r: 8, c: CY }, ms: 220 }))
    .concat([F({ view: BARE, lh: [11, 3], ...LAMP(CY2), head: [1, 1], vfx: [...ray(14), bolt(31, 15)], fx: [["bang", 18, -6, AMBER]], ms: 380 })]);

  // Fail: the spanner slips out of his grip and clangs against his mask. Stars.
  FAIL[NAME] = [
    { gear: [0, -2], ms: 120 },
    { gear: [-2, -5], ms: 100 },
    { gear: [-3, -6], ...HAT(1, 1), fx: [["bang", 6, -6, SPARK]], vfx: [["dots", SPARK, 12, 0, 16, -1]], ms: 120 },
    { gear: [0, 3], ...HAT(0, 1), fx: [["dizzy", 12, -4]], ms: 300 },
    P(LH(10, 2), { gear: [0, 3], ...HAT(0, 1), band: 1, fx: [["dizzy", 15, -5]], ms: 600 }),
    P(LH(10, 2), { gear: [0, 3], ...HAT(0, 1), band: 1, blink: 1, ms: 500 }),
  ];

  // Hello: turned to you, he lifts the mask off his head an inch.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 160 },
    { view: FRONT, rh: [17, 1], in: 1, ms: 200 },
    { view: FRONT, rh: [17, 0], ...HAT(-1), ...LAMP(CY2), ms: 260 },
    { view: FRONT, rh: [17, 0], ...HAT(-2), ms: 300 },
    { view: FRONT, rh: [17, 1], ms: 200 },
    { view: FRONT, blink: 1, in: 1, ms: 140 }, { view: FRONT, ms: 400 },
  ]).frames;

  const cog = (k) => pix(11, -7, k ? [".c.c.", "ccccc", ".c.c.", "ccccc", ".c.c."] : ["c.c.c", ".ccc.", "cc.cc", ".ccc.", "c.c.c"], { c: "#b0b8c4" });
  const print = pix(9, 11, ["bbbbbbbb", "bwwwbbbb", "bwbwwwbb", "bwbbbwwb", "bbbbbbbb"], { b: BLUE, w: BLUEL });
  const radio = (x, on) => [["dots", INK, x, 6, x + 1, 6, x, 7, x + 1, 7, x, 8, x + 1, 8], ["dots", IRON, x, 3, x, 4, x, 5], ["dots", on ? GREEN : "#2a5a3a", x + 1, 7]];
  const mug = (x, y) => [["dots", "#c84a3a", x, y, x + 1, y, x, y + 1, x + 1, y + 1], ["dots", "#e86a5a", x + 2, y]];
  const steam = (x, y, k) => ["dots", STEAM, x + (k % 2), y, x + 1 - (k % 2), y - 2];
  const sandwich = (bit) => pix(19, 8, bit ? ["bbb.", "lll.", "bbb."] : ["bbbb", "llll", "bbbb"], { b: BREAD, l: LEAF });
  // A steel plate stood up in front of him, its seam welded top to bottom.
  const SEAM = [[23, 11], [23, 13], [23, 15], [23, 17], [23, 19], [23, 21], [23, 23], [23, 25]];
  const steel = [...pix(23, 10, Array(17).fill("ss"), { s: "#5a6472" }), ["dots", "#3a4250", 25, 10, 25, 26]];
  // A blueprint pinned on an easel in front of him.
  const sheet = [...pix(21, 8, Array(6).fill("bbbbbbbbbbbb"), { b: BLUE }), ["trail", 22, 14, 21, 34, WOOD], ["trail", 31, 14, 32, 34, WOOD]];
  const LINES = [[22, 9, 25, 9], [25, 9, 25, 11], [25, 11, 30, 11], [30, 11, 30, 9]];
  const mast = pix(25, 8, [".i.", ".i.", "iii", ".i.", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", "i.i", "iii", "i.i", "iii"], { i: IRON });
  // A pressure gauge: the dial's arc green, amber, red, its needle swinging right as it fills.
  const NEEDLE = [[10, -6], [11, -7], [13, -7], [14, -6]];
  const gauge = (n) => [...pix(9, -9, [".ggaRR.", "w.....w", "w.....w", "wwwwwww"], { w: "#d8dce4", g: GREEN, a: AMBER, R: RED }),
    ["dots", n >= 3 ? RED : INK, 12, -6, ...NEEDLE[n]]];
  const bell = (dx) => [...pix(10 + dx, -9, [".rrr.", "rrrrr", "rrrrr", "rrrrr", "..y.."], { r: RED, y: AMBER }), ["dots", STEAM, 8 + dx, -8, 16 + dx, -8]];
  const thermos = (x, y) => pix(x, y, ["ii", "gg", "gg", "gg"], { i: IRON, g: "#3a7a4a" });
  const broom = (x, y, k) => [["trail", x, y, x + 3 + k, 33, WOOD], ["trail", x + 1, y, x + 4 + k, 33, WOODD], ["dots", BREAD, x + 2 + k, 34, x + 3 + k, 34, x + 4 + k, 34, x + 5 + k, 34]];
  const siren = (k) => [["dots", k ? RED : COP, 3, 3, 4, 3, 3, 4, 4, 4], ["dots", k ? COP : RED, 23, 3, 24, 3, 23, 4, 24, 4]];

  // His crew, a site gang of critters on one line: Chip, a beaver in a hard hat, saws a plank on a
  // sawhorse; two adds Digger, a mole who pops out of a trench under the plank throwing dirt; three
  // adds Honk, a goose in a hi-vis vest, flipping the sign from STOP to SLOW. He runs them all off a
  // clipboard. The subagent clip is Chip arriving with his first plank on his head.
  const BV = { Y: "#f8d040", b: "#8a5a30", B: "#a8743e", T: "#f4f0e0", k: INK, t: "#5a3a20" };
  const chip = (x, y, k) => pix(x, y, ["...YYY...", "..bbbbb..", ".TbkbBb..", "..bbbbb..", ".bbBBbb..", ".bbbbbbtt", k ? "..b..b.tt" : ".b...b.tt"], BV);
  const plank = (x, y) => pix(x, y, ["wwwwwwww", "WWWWWWWW"], { w: WOOD, W: WOODD });
  const horse = pix(41, 31, ["iiiiiiii", "i.i..i.i", "i.i..i.i", "i.i..i.i"], { i: "#6a5a4a" });
  const saw = (k) => [["trail", 46 + k, 29, 50 + k, 31, "#c8ccd4"], ["dots", "#7a8496", 47 + k, 30, 48 + k, 30]];
  const mole = (h) => h ? pix(35, 34 - h, ["..l..", ".mmm.", "pmkmm", "mmmmm", "mmmmm"].slice(0, h), { m: "#6a6070", p: "#f0a0b0", l: "#fff0c0", k: INK }) : [];
  const mound = pix(34, 33, [".ddddd.", "ddddddd", "ddddddd"], { d: "#8a6a40" });
  const goose = (sign) => [...pix(27, 21, ["..ww..", "..wwo.", "..ww..", "..ww..", ".wwww.", "wwwwww", "wvvvww", "wvvvw.", ".www..", "..o.o.", "..o.o.", ".oo.oo"], { w: "#f0ece0", o: "#f08a30", v: "#f49a30" }),
    ["trail", 33, 15, 33, 32, IRON], ...pix(31, 10, [".rrr.", "rwwwr", "rrrrr", "rwwwr", ".rrr."], { r: sign ? GREEN : RED, w: WHITE })];
  const crew = (n, f) => {
    const out = [...horse, ...plank(41, 29), ...chip(49, 28, f % 2), ...saw(f % 2), ["dots", BREAD, 47, 32 + (f % 3), 48, 34 - (f % 2)]];
    if (n >= 2) {
      const h = [5, 4, 2, 0, 0, 3, 5, 5][f];
      out.push(...mound, ...mole(h));
      if (h === 5) out.push(["dots", "#8a6a40", 33 - (f % 2), 28, 32, 26, 40 + (f % 2), 27]);
    }
    if (n === 3) out.push(...goose(f >= 4));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => F({ view: BARE, rh: [19, 15], head: [1, f >= 4 ? 1 : 0],
    blink: f === 3 ? 1 : 0, vfx: [...board(19, 10, f === 6), ...crew(n, f)], fx: n === 3 && f === 4 ? [["note", 30, 6, AMBER]] : [], ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: scratching under the mask, a cog turning over his head.
    think: { loop: true, frames: [0, 1, 0, 1].map((k, i) => F({ view: BARE, lh: [10, 3 + (i % 2)], vfx: cog(k), ms: 240 })) },
    // Reading: a blueprint held open against the apron in both hands.
    read: { loop: true, frames: [
      F({ view: BARE, lh: [9, 15], rh: [17, 15], head: [0, 1], vfx: print, ms: 600 }),
      F({ view: BARE, lh: [9, 15], rh: [17, 15], head: [0, 1], vfx: [...print, ["dots", WHITE, 13, 13]], ms: 400 }),
      F({ view: BARE, lh: [9, 15], rh: [17, 15], head: [0, 1], blink: 1, vfx: print, ms: 140 }),
    ] },
    // Asking: he taps the tester; it flickers magenta and won't make up its mind.
    question: { loop: true, frames: [
      F({ view: BARE, rh: [15, 19], ...TESTER(MAG), head: [0, 1], ms: 200 }),
      F({ view: BARE, rh: [15, 19], ...TESTER(CY), head: [0, 1], ms: 200 }),
      F({ view: BARE, rh: [15, 19], ...TESTER(MAG), head: [1, 0], fx: [["ask", 22, -6, AMBER]], ms: 300 }),
      F({ view: BARE, ...TESTER(MAG), head: [1, -1], fx: [["ask", 22, -6, AMBER]], ms: 500 }),
    ] },
    // Listening: turned to you, a glove cupped at the side of his head, the sound coming in.
    listen: { loop: true, frames: [
      F({ view: FRONT, lh: [6, 6], ms: 200 }),
      F({ view: FRONT, lh: [6, 6], head: [-1, 0], vfx: [["arc", 3, 6, 3, 120, 240, STEAM, 1]], ms: 200 }),
      F({ view: FRONT, lh: [6, 6], head: [-1, 0], vfx: [["arc", 3, 6, 5, 120, 240, IRON, 1]], ms: 260 }),
      F({ view: FRONT, lh: [6, 6], head: [-1, 1], blink: 1, ms: 300 }),
    ] },
    // Speaking: turned to you, into a walkie-talkie, with a crackle after every line.
    speak: { loop: true, frames: [
      F({ view: FRONT, rh: [17, 9], vfx: radio(17, 1), fx: [["talk", 22, -6, WHITE]], ms: 180 }),
      F({ view: FRONT, rh: [17, 9], vfx: radio(17, 0), ms: 130 }),
      F({ view: FRONT, rh: [17, 9], vfx: [...radio(17, 1), ["dots", STEAM, 16, 2, 20, 3]], fx: [["talk", 22, -6, WHITE]], ms: 180 }),
      F({ view: FRONT, rh: [17, 9], vfx: radio(17, 0), blink: 1, ms: 300 }),
    ] },
    // Dancing: a shuffle, the spanner swinging like a cane, the mask bobbing.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => ({
      gear: [[1, -1], [0, 0], [-1, -1], [0, 0]][k], ...HAT(k % 2 ? -1 : 0), dx: [0, 1, 0, -1][k],
      legs: [{ rows: [27, 35], cols: k % 2 ? [6, 12] : [13, 20], dy: -1 }], fx: k === 1 ? [["note", 24, -6, AMBER]] : [], ms: 200,
    })) },
    // Swallowing (a dropped file): hot coffee out of a mug, blown on first.
    swallow: keys(false, [
      { view: BARE, rh: [19, 11], vfx: [...mug(19, 9), steam(20, 7, 0)], ms: 260 },
      { view: BARE, rh: [20, 9], vfx: [...mug(20, 7), steam(21, 5, 1)], fx: [["dot", 23, 5]], ms: 260 },
      { view: BARE, rh: [21, 7], head: [0, -1], vfx: mug(21, 5), ms: 400 },
      { view: BARE, rh: [19, 11], vfx: [...mug(19, 9), steam(20, 7, 1)], ms: 200 },
      { view: BARE, band: 1, blink: 1, in: 1, ms: 300 }, { view: BARE, ms: 300 },
    ]),
    // Preening: he wipes the mask's lens clean with a rag until it shines.
    preen: keys(false, [
      { view: BARE, rh: [12, 3], vfx: [["dots", WHITE, 12, 2, 13, 2]], ms: 160 },
      { view: BARE, rh: [16, 3], vfx: [["dots", WHITE, 15, 2, 16, 2]], ms: 160 },
      { view: BARE, rh: [12, 3], vfx: [["dots", WHITE, 12, 2, 13, 2]], ms: 160 },
      { view: BARE, rh: [16, 3], vfx: [["dots", WHITE, 15, 2, 16, 2]], ms: 160 },
      { view: BARE, recolor: { g: CY2 }, fx: [["star", 15, -1, WHITE]], in: 1, ms: 300 },
      { view: BARE, ms: 400 },
    ]),
    // Startled: he jumps with both gauntlets up, the mask jumps higher, and it drops down over his face.
    startle: { loop: false, frames: [
      F({ view: BARE, lh: [4, 9, 1], rh: [21, 9, 1], ...HAT(-2), dy: -2, fx: [["bang", 22, -8, AMBER]], ms: 120 }),
      F({ view: BARE, lh: [4, 9, 1], rh: [21, 9, 1], ...HAT(-1), dy: -1, fx: [["bang", 22, -8, AMBER]], ms: 120 }),
      F({ view: BARE, ...DOWN, dy: -1, ms: 120 }),
      F({ view: BARE, ...DOWN, ms: 300 }),
      F({ view: BARE, ms: 400 }),
    ] },
    // Basking: lunch break in the sun, a sandwich, eyes half shut.
    sun: { loop: true, frames: [
      F({ view: BARE, rh: [18, 11], head: [0, -1], vfx: sandwich(0), lamp: { x: 14, y: -4, r: 12, c: "#ffe08a" }, ms: 500 }),
      F({ view: BARE, rh: [19, 10], head: [0, -1], vfx: sandwich(0), lamp: { x: 14, y: -4, r: 12, c: "#ffe08a" }, ms: 200 }),
      F({ view: BARE, rh: [18, 11], head: [0, -1], band: 1, vfx: [...sandwich(1), ["dots", BREAD, 21, 14, 23, 18]], lamp: { x: 14, y: -4, r: 12, c: "#ffe08a" }, ms: 600 }),
      F({ view: BARE, rh: [18, 11], head: [0, -1], blink: 1, vfx: sandwich(1), lamp: { x: 14, y: -4, r: 12, c: "#ffe08a" }, ms: 500 }),
    ] },
    // Threatening: the spanner slapped into his open palm, again and again.
    threat: { loop: true, frames: [
      P(LH(19, 14), { gear: [0, -2], ms: 220 }),
      P(LH(19, 14), { gear: [-1, 0], fx: [["vein", 22, -7, RED]], vfx: [["dots", WHITE, 18, 12]], ms: 120 }),
      P(LH(19, 14), { gear: [0, -2], ...LAMP(AMBER), ms: 220 }),
      P(LH(19, 14), { gear: [-1, 0], vfx: [["dots", WHITE, 18, 12]], ms: 200 }),
    ] },
    // Gaping: a big yawn under the mask.
    gape: { loop: true, frames: [
      F({ view: BARE, head: [0, -1], blink: 1, ms: 300 }),
      F({ view: BARE, head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [17, 22], dy: 1 }], vfx: [["dots", INK, 17, 6, 18, 6, 19, 6, 20, 6]], ms: 500 }),
      F({ view: BARE, blink: 1, ms: 160 }), F({ view: BARE, ms: 500 }),
    ] },
    // Taking off: a pair of boot thrusters he built himself.
    fly: { loop: true, frames: TK.rise([9, 16]).map((f) => P(LH(11, 2), f)) },
    // Editing: mask down, a torch in his glove, he welds a seam along a steel plate, the bead
    // glowing behind it.
    edit: { loop: true, frames: [2, 4, 6, 8].map((n) => F({ view: BARE, rh: [21, SEAM[n - 1][1] + 1], ...DOWN,
      head: [1, n > 4 ? 1 : 0], vfx: [...steel, ["dots", "#ff9a3a", ...SEAM.slice(0, n - 1).flat()], ["dots", WHITE, ...SEAM[n - 1]], ["dots", CY2, SEAM[n - 1][0] + 1, SEAM[n - 1][1] - 1, SEAM[n - 1][0] + 2, SEAM[n - 1][1] + 1]],
      lamp: { x: SEAM[n - 1][0], y: SEAM[n - 1][1], r: 7, c: CY }, ms: 200 })) },
    // Planning: a blueprint on the floor, the plan ruled out on it line by line.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => F({ view: BARE, rh: [Math.min(LINES[n - 1][2], 26), LINES[n - 1][3] + 1],
      head: [1, 0], blink: k === 4 ? 1 : 0, vfx: [...sheet, ...LINES.slice(0, n).map(([a, b, c, d]) => ["trail", a, b, c, d, BLUEL]), ["dots", BLUEL, ...LINES.slice(0, n).flatMap(([a, b, c, d]) => [a, b, c, d])]], ms: k === 3 ? 420 : 260 })) },
    // A helper sent: he whistles, and Chip the beaver waddles in with a plank on his head, drops it on
    // the sawhorse and starts to saw; a thumbs up. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [20, 7], head: [1, 0], vfx: horse, fx: [["note", 24, -4, WHITE]], ms: 300 }),
      ...[58, 55, 52, 50].map((x, k) => F({ view: BARE, head: [1, 0], vfx: [...horse, ...chip(x, 28, k % 2), ...plank(x - 2, 26)], ms: 160 })),
      F({ view: BARE, head: [1, 1], vfx: [...horse, ...plank(41, 29), ...chip(49, 28, 0)], ms: 200 }),
      F({ view: BARE, head: [1, 1], vfx: [...horse, ...plank(41, 29), ...chip(49, 28, 1), ...saw(0), ["dots", BREAD, 47, 33]], ms: 200 }),
      F({ view: BARE, rh: [21, 8], head: [1, 1], vfx: [thumb(21, 8), ...horse, ...plank(41, 29), ...chip(49, 28, 0), ...saw(1), ["dots", BREAD, 48, 34]], ms: 400 }),
    ] },
    // The web: the tester clipped onto a radio mast; the signal goes out, and it comes back green.
    web: { loop: true, frames: [
      F({ view: BARE, rh: [24, 17], head: [1, 0], vfx: mast, ...TESTER(CY), ms: 200 }),
      F({ view: BARE, rh: [24, 17], head: [1, 0], vfx: [...mast, ["arc", 26, 8, 3, 200, 340, CY, 1]], ms: 160 }),
      F({ view: BARE, rh: [24, 17], head: [1, 0], vfx: [...mast, ["arc", 26, 8, 5, 200, 340, CYD, 1]], ms: 160 }),
      F({ view: BARE, rh: [24, 17], head: [1, -1], vfx: [...mast, ["dots", GREEN, 26, 6]], ...TESTER(GREEN), ms: 300 }),
      F({ view: BARE, ...TESTER(GREEN), blink: 1, ms: 200 }),
    ] },

    // Context nearly full: turned to you, a pressure gauge over his head swings into the red, steam
    // leaks out under the mask and he wipes his brow.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => F({ view: FRONT, rh: n >= 2 ? [15, 4] : undefined, head: [0, n >= 2 ? 1 : 0], band: n >= 2 ? 1 : 0,
      ...LAMP(n >= 3 ? AMBER : CY), vfx: [...gauge(n), ["dots", STEAM, 5, 3 - n, 21, 2 - n]], ms: n === 3 ? 600 : 400 })) },
    // A tool failed and the job goes on: the spanner slips off the bolt, he skins a knuckle, shakes the
    // hand out, blows on it, and gets back on the bolt.
    stumble: { loop: false, frames: [
      { gear: [0, -1], ms: 140 },
      { gear: [2, 1], fx: [["spark", 25, 14, SPARK]], vfx: [["dots", SPARK, 26, 12, 27, 15]], ms: 100 },
      P(LH(12, 8), { gear: [1, 1], head: [0, 1], fx: [["bang", 20, -6, AMBER]], ms: 200 }),
      P(LH(10, 9), { gear: [1, 1], ms: 100 }), P(LH(13, 9), { gear: [1, 1], ms: 100 }), P(LH(10, 9), { gear: [1, 1], ms: 100 }),
      P(LH(19, 7), { gear: [1, 1], head: [1, 0], vfx: [["dots", STEAM, 22, 6, 23, 5]], ms: 300 }),
      { gear: [0, -1], ms: 200 }, { ms: 400 },
    ] },
    // Before he sleeps: a big stretch, both gauntlets up, the jaw open; then the arms fold, the lens
    // goes dark and the mask tips down.
    yawn: keys(false, [
      { view: BARE, ms: 160 },
      { view: BARE, lh: [4, 2], rh: [22, 2], head: [0, -1], in: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [17, 22], dy: 1 }], vfx: [["dots", INK, 17, 6, 18, 6, 19, 6, 20, 6]], ms: 600 },
      { view: BARE, lh: [4, 2], rh: [22, 2], head: [0, -1], ...LAMP(CYD), ms: 300 },
      { view: BARE, ...FOLD, in: 1, ...LAMP("#16607a"), ms: 300 },
      { view: BARE, ...FOLD, ...HAT(1), ...LAMP(OFF), band: 1, ms: 900 },
    ]),
    // The user stopped him: turned to you, he puts the tool down at once: both gloves up, open, the
    // lens amber, one nod.
    stopped: keys(false, [
      { view: FRONT, ms: 100 },
      { view: FRONT, lh: [4, 12, 1], rh: [21, 12, 1], in: 1, ...LAMP(AMBER), vfx: [["dots", AMBER, 12, -6, 12, -5, 12, -4, 12, -3, 15, -6, 15, -5, 15, -4, 15, -3]], ms: 400 },
      { view: FRONT, lh: [4, 12, 1], rh: [21, 12, 1], head: [0, 1], ...LAMP(AMBER), vfx: [["dots", AMBER, 12, -6, 12, -5, 12, -4, 12, -3, 15, -6, 15, -5, 15, -4, 15, -3]], ms: 220 },
      { view: FRONT, lh: [4, 12, 1], rh: [21, 12, 1], ...LAMP(AMBER), ms: 400 },
      { view: FRONT, in: 1, ...LAMP(CY), ms: 700 },
    ]),
    // Out of turns until the plan resets: he pours coffee out of a thermos and waits, tapping a boot,
    // steam curling up.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, lh: [14, 15], rh: k < 2 ? [17, 10] : [19, 12], head: [0, 1],
      legs: k % 2 ? [TAP] : [], vfx: [...thermos(k < 2 ? 15 : 13, k < 2 ? 8 : 12), ...mug(14, 14), ...(k < 2 ? [["dots", "#6a3a20", 16, 12, 15, 13]] : [steam(15, 12 - (k % 2), k)])],
      blink: k === 5 ? 1 : 0, ms: 320 })) },
    // The checks passed: turned to you, he throws the mask up and catches it, both fists up, sparks.
    celebrate: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [4, 3], rh: [21, 3], in: 1, ...HAT(-4), ...TESTER(GREEN), vfx: [["burst", 24, -4, 3, SPARK]], ms: 220 },
      { view: FRONT, lh: [4, 2], rh: [21, 2], ...HAT(-7), ...TESTER(GREEN), vfx: [["dots", SPARK, 2, 0, 26, 2, 6, -3, 22, -5]], fx: [["note", 25, -8, AMBER]], ms: 240 },
      { view: FRONT, lh: [4, 3], rh: [21, 3], ...HAT(-3), ...TESTER(GREEN), vfx: [["dots", "#ff9a3a", 3, 6, 25, 4, 1, 12, 27, 10]], ms: 220 },
      { view: FRONT, lh: [4, 2], rh: [21, 2], ...TESTER(GREEN), fx: [["star", 22, -2, GREEN]], ms: 260 },
      { view: FRONT, in: 1, ...TESTER(GREEN), ms: 400 },
    ]),
    // The checks failed: sirens. He grabs a broom and sweeps, fast, looking very busy, as the lights
    // sweep red and blue across him.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, ...(k ? { lh: [17, 18], rh: [19, 15] } : {}),
      head: k ? [1, 1] : [0, -1], dx: k ? [0, 1, 0, -1, 0][k - 1] : 0, ...LAMP(k % 2 ? COP : RED),
      vfx: [...siren(k % 2), ...(k ? broom(18, 15, k % 2) : [])], lamp: { x: k % 2 ? 0 : 28, y: 4, r: 10, c: k % 2 ? COP : RED },
      fx: k === 0 ? [["bang", 12, -8, RED]] : k % 2 ? [] : [["dot", 25, 33]], ms: 200 })) },
    // An answer about to run out of time: turned to you, the site's alarm bell rings over his head and he
    // points up at it, a boot tapping.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [20, 2], ...LAMP(k % 2 ? AMBER : CY2),
      legs: k % 2 ? [TAP] : [], vfx: [...bell(k % 2 ? 1 : -1), bang(26, -8, k % 2 ? RED : AMBER)], ms: 200 })) },
    // His gang at work beside him: Chip, then Digger, then Honk.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = TK.bird("gyps-bengalensis");
  HEADS[NAME] = { rows: [
    "..oooo...", ".oMggMz..", "ooooooo..", ".xfkEfbb.", ".fffffbbB", "...RLR...",
  ], pal: { o: "#767e90", M: "#2b2a33", g: CY, z: "#f8d040", x: "#4a2016", f: "#4c4956", k: INK, E: AMBER, b: "#e0d8c8", B: "#a89878", R: "#e6e6ec", L: "#7e5636" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
// The Gear Engineer's wings. Under the coverall he is still the white-rumped vulture: folded wings that
// hang to his knees. Here they open, drawn under him (under: a picture beneath the body), so his mask,
// beak and shoulders stay in front: shaken out at rest, flared with the swing of the spanner, one lifted
// to wave, both spread wide in the sun at lunch as the real bird sunbathes, mantled in a threat, jerked
// open in a fright, thrown up with the mask when the checks pass, stretched in the yawn, beating in the
// take-off. Seen from the front the underside shows: black flight feathers and the bird's white band of
// underwing coverts along the leading edge.
{
  const NAME = "Gear Engineer";
  const SPARK = TK.SPARK;
  // The same feathers as the folded wings (blackD body, the lighter scallops), and the white band.
  const WINGC = { W: "#2b2a33", Y: "#3b3a46", v: "#55545f", y: "#6a6976", S: "#ecebf0", s: "#b2b0be" };
  // A wing as rows: the leading edge rises from the root (w-1, root) to the wrist (0, 0); under it the white
  // covert band, then scalloped coverts, then the flight feathers in rows of quills; the primaries hang
  // under the outer wing and end in separate fingers.
  const wingRows = (w, h, root) => Array.from({ length: h }, (_, y) => {
    const r = y <= root ? Math.round((y / root) * (w - 1)) : Math.max(1, w - 1 - Math.round(((y - root) * (w - 1)) / (h - root)));
    return Array.from({ length: w }, (_, x) => {
      if (x > r) return ".";
      if (y >= h - 4 && x % 2) return ".";
      if (y >= h - 2 && x % 4 === 2) return ".";
      const d = r - x;
      if (y <= root && d === 0) return "y";
      if (y <= root + 1 && d === 1) return "S";
      if (y <= root + 1 && d === 2) return "s";
      if (y <= root + 2 && d >= 3 && d <= 4) return (x + y) % 2 ? "v" : "Y";
      return x % 2 ? "Y" : "W";
    }).join("");
  });
  const flip = (rows) => rows.map((r) => [...r].reverse().join(""));
  // The shoulders the wings grow from: (7, 10) and (19, 10).
  const SHAPE = { 2: [10, 26, 11], 1: [8, 19, 6], 3: [10, 22, 5] }; // 2 raised and spread, 1 half open (mantled), 3 spread level
  const wingL = (open) => { const [w, h, root] = SHAPE[open]; return pix(7 - (w - 1), 10 - root, wingRows(w, h, root), WINGC); };
  const wingR = (open) => { const [w, h, root] = SHAPE[open]; return pix(19, 10 - root, flip(wingRows(w, h, root)), WINGC); };
  const WF = (open) => [...wingL(open), ...wingR(open)];
  // The folded wings leave the drawing while the open ones show (the near one, the far one, or both).
  const FL = { chars: "Yvw", rows: [9, 28], cols: [0, 5], dy: 40 }, FR = { chars: "Yvw", rows: [9, 28], cols: [19, 26], dy: 40 };
  // A shrug: the folded wings lift a pixel, the tips first.
  const SHRUG = [{ chars: "Yvw", rows: [9, 28], cols: [0, 5], dy: -1 }, { chars: "Yvw", rows: [9, 28], cols: [19, 26], dy: -1 }];
  const open = (f, under, hide = [FL, FR]) => ({ ...f, moves: [...(f.moves ?? []), ...hide], under: [...(f.under ?? []), ...under] });
  // Feathers shaken loose, and the dust off them.
  const down = (s) => ["dots", "#d8d6e0", ...[[2, 14], [26, 9], [0, 20], [29, 17], [4, 6]].map(([x, y], k) => [x + ((s + k) % 3) - 1, y + s]).flat()];
  const dust = (s) => ["dots", "#8a8494", -1 + s, 30 - s, 28 - s, 31 - s, 3, 26 + s, 25, 25 + s];

  // Idle: now and then he rouses, as the bird does: a shrug, the wings shaken half open, a feather
  // drifting off, and they fold again.
  const I = IDLE[NAME];
  IDLE[NAME] = [...I.slice(0, -2),
    { moves: SHRUG, band: -1, ms: 180 },
    open({ band: -1, vfx: [dust(0)] }, WF(1)), { ...open({ vfx: [down(0)] }, WF(3)), ms: 140 },
    { ...open({ band: -1, vfx: [down(2)] }, WF(1)), ms: 120 },
    { moves: SHRUG, vfx: [down(4)], ms: 160 }, { vfx: [["dots", "#d8d6e0", 1, 27]], ms: 300 },
    ...I.slice(-2)].map((f) => ({ ms: 140, ...f }));

  // Attack: the wings flare half open as the spanner goes up behind his head, spread with the blow
  // (the dust jumps off the ground), and fold back while the bolt flies off.
  ACTIONS[NAME] = ACTIONS[NAME].map((f, i) => (i < 2 ? open(f, WF(1))
    : i === 2 ? open({ ...f, vfx: [...(f.vfx ?? []), dust(1)] }, WF(3))
    : i === 3 ? open(f, WF(1)) : f));

  // Hello: the mask lifted with one glove, and he waves with the other wing.
  HELLO[NAME] = HELLO[NAME].map((f, i) => (i >= 2 && i <= 5 ? open(f, wingL(i % 2 ? 1 : 2), [FL]) : f));

  // Done: as the thumb goes up, the wings shrug open a little, pleased.
  DONE[NAME] = DONE[NAME].map((f, i) => (i === 4 ? open(f, WF(1)) : i === 5 ? { ...f, moves: [...(f.moves ?? []), ...SHRUG] } : f));

  const U = UNIQUE[NAME];
  Object.assign(U, {
    // Lunch in the sun: he spreads both wings wide and holds them up to it, as a vulture warms itself,
    // and eats his sandwich like that.
    sun: { ...U.sun, frames: U.sun.frames.map((f, k) => open(f, WF(k === 1 ? 3 : 2))) },
    // Threatening: the wings mantled half open behind the spanner slapping into his palm.
    threat: { ...U.threat, frames: U.threat.frames.map((f, k) => open(f, WF(k % 2 ? 3 : 1))) },
    // Startled: the wings jerk open with the jump and fall shut as the mask drops.
    startle: { ...U.startle, frames: U.startle.frames.map((f, i) => (i === 0 ? open(f, WF(3)) : i === 1 ? open(f, WF(1)) : f)) },
    // The checks passed: the wings go up wide as he throws the mask.
    celebrate: { ...U.celebrate, frames: U.celebrate.frames.map((f, i) => (i >= 2 && i <= 4 ? open(f, WF(i === 3 ? 2 : 3)) : i === 5 ? open(f, WF(1)) : f)) },
    // The yawn is a bird's stretch too: both wings out with the arms, then folded with them.
    yawn: { ...U.yawn, frames: U.yawn.frames.map((f, i) => (i === 2 ? open(f, WF(2)) : i === 3 ? open(f, WF(3)) : i === 4 ? open(f, WF(1)) : f)) },
    // Preening: the lens wiped clean, he rouses and shakes his feathers into place.
    preen: { ...U.preen, frames: [...U.preen.frames.slice(0, 5),
      open({ ...U.preen.frames[5], vfx: [down(0)] }, WF(1)), open({ side: "bare", vfx: [down(2)], ms: 140 }, WF(3)),
      { side: "bare", moves: SHRUG, vfx: [down(4)], ms: 200 }, ...U.preen.frames.slice(6)] },
    // Dancing: a wing flicks out on each step, left, then right.
    dance: { ...U.dance, frames: U.dance.frames.map((f, k) => (k === 0 ? open(f, wingL(1), [FL]) : k === 2 ? open(f, wingR(1), [FR]) : f)) },
    // An answer running out of time: he flaps at the bell, impatient.
    hurry: { ...U.hurry, frames: U.hurry.frames.map((f, k) => open(f, WF(k % 2 ? 3 : 1))) },
  });

  // Taking off: the wings beat as the boot thrusters lift him, until he turns into the bird.
  const fly = U.fly;
  let beat = 0;
  const firstChange = fly.frames.findIndex((f) => f.recolor || f.dissolve);
  U.fly = { ...fly, frames: fly.frames.map((f, i) => (i < firstChange && i > 0 ? open(f, WF([1, 3, 2, 3][beat++ % 4])) : f)) };
}
