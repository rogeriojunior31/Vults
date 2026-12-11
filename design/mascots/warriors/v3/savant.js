// Era V. The Arc Savant, an Egyptian vulture: his body, his tesla fork and his views.
{
  const G = (lines) => lines.map((s) => (s.replace(/\.+$/, "").match(/(.)\1*/g) ?? []).map((m) => (m.length > 1 ? m.length : "") + m[0]).join(" "));
  const CY = "#3ae0ff", CY2 = "#d2fbff", CYD = "#1a8aa8", VIO = "#b48aff";
  Object.assign(RAMPS, {
    labCoat: ["#7e8496", "#aab0c0", "#d2d6e0", "#eef0f6"],
    egyW: ["#9a9488", "#c8c2b4", "#ece6da", "#fbf8f0"],
    rubber: ["#121216", "#1e1e24", "#2c2c34", "#40404a"],
  });
  const NAME = "Arc Savant";
  const FRONT = [
    ".OOOOO..................X....X",
    "OOOeOOO....w.w..........X.ee.X",
    ".OOOOO...wwgggggw........X..X.",
    "..uUu...wwwgnngnngw......XXXX.",
    "..UuU.w.wwwwwwYYYYw.......Uu..",
    "..uUuw.wwwwwwYYEYYbbbbbbB.uU..",
    "..UuUww.wwwwwYYYYYbbbbb.B.Uu..",
    "..uUu.w.wwwwwwYYYY........uU..",
    "..UuU..w.wwwwwwww.........Uu..",
    ".PPPPLLLLlwwwwlLLLL.......xx..",
    ".PPPPLLLLLlaaalLLLLL......xx..",
    ".PsPPLLLLLlaaalLLLLLL.....xx..",
    ".PPPPLLL.LlasalL.LLL......xx..",
    ".PsPPLLL.LlaaalL.LLL......xx..",
    ".PPPPLLL.LlaaalL.LLL......xx..",
    ".PsPPLLL.LlaaalLL.LLLLLqqqqx..",
    ".PPPPLLL.LlaaalLL.LLLLLqqqqx..",
    ".....LLLRRRRRRRRL.........xx..",
    ".....qqLLsRsRsRLL.........xx..",
    ".....qqLLLlaaalLLL........xx..",
    ".....qqLLLlaaalLLL........xx..",
    "......LLLLl.ddlLLLL.......xx..",
    "......LLLLl.ddlLLLLL......xx..",
    "......LLLLl.d.lLLLLL......xx..",
    "......LLLL..d..LLLLL......xx..",
    "........ddddd.ddddd.......xx..",
    "........ddddd.ddddd.......xx..",
    "........ddddd.ddddd.......xx..",
    "........ddddd.ddddd.......xx..",
    "........ddddd.ddddd.......xx..",
    "........fffff.fffff.......xx..",
    "........fsfff.fffsf.......XX..",
    "........fffff.fffff...........",
    ".......ffffff.ffffff..........",
    ".......ffffff.ffffff..........",
    ".......ttttttt.ttttttt........",
  ];
  const BARE = [
    ".OOOOO........................",
    "OOOeOOO....w.w................",
    ".OOOOO...wwgggggw.............",
    "..uUu...wwwgnngnngw...........",
    "..UuU.w.wwwwwwYYYYw...........",
    "..uUuw.wwwwwwYYEYYbbbbbbB.....",
    "..UuUww.wwwwwYYYYYbbbbb.B.....",
    "..uUu.w.wwwwwwYYYY............",
    "..UuU..w.wwwwwwww.............",
    ".PPPPLLLLlwwwwlLLLL...........",
    ".PPPPLLLLLlaaalLLLLL..........",
    ".PsPPLLLLLlaaalLLLLLL.........",
    ".PPPPLLL.LlasalL.LLL..........",
    ".PsPPLLL.LlaaalL.LLL..........",
    ".PPPPLLL.LlaaalL.LLL..........",
    ".PsPPLLL.LlaaalLL.LL..........",
    ".PPPPLLL.LlaaalLL.LL..........",
    ".....LLLRRRRRRRRL.LL..........",
    ".....qqLLsRsRsRLL.LL..........",
    ".....qqLLLlaaalLLLqq..........",
    ".....qqLLLlaaalLLLqq..........",
    "......LLLLl.ddlLLLL...........",
    "......LLLLl.ddlLLLLL..........",
    "......LLLLl.d.lLLLLL..........",
    "......LLLL..d..LLLLL..........",
    "........ddddd.ddddd...........",
    "........ddddd.ddddd...........",
    "........ddddd.ddddd...........",
    "........ddddd.ddddd...........",
    "........ddddd.ddddd...........",
    "........fffff.fffff...........",
    "........fsfff.fffsf...........",
    "........fffff.fffff...........",
    ".......ffffff.ffffff..........",
    ".......ffffff.ffffff..........",
    ".......ttttttt.ttttttt........",
  ];
  const FACE = [
    "........wwwwYYYYwwww..........",
    ".......wwwYEYbbYEYww..........",
    "........wwYYYbbYYYww..........",
    "........w.wYYBBYYw.w..........",
    "........w.wwwwwwww.w..........",
  ];


  WARRIORS.push({
    name: NAME, species: "Egyptian vulture", waist: 20, era: 5,
    regions: {
      O: "chrome", e: flat(CY2), u: "copper", U: { ramp: "copper", tone: 0 }, P: "carbon", s: flat(CY),
      w: "egyW", g: "brassR", n: flat(CY), L: "labCoat", Y: "yHeadT", E: flat("#2a1a10"), b: "ash", B: { ramp: "black", tone: 1 },
      l: { ramp: "labCoat", tone: 1 }, a: "rubber", R: "leather", q: "rubber", k: "rubber", d: "slate", f: "rubber", t: "black", x: "carbon", X: "chrome",
    },
    lamp: { x: 5, y: 1, r: 5, c: CY },
    marks: [],
    glints: [[3, 0, "O"]],
    rows: G(FRONT),
    views: { bare: G(BARE), front: G([...BARE.slice(0, 4), ...FACE, ...BARE.slice(9)]) },
  });
  ANIM[NAME] = {
    head: { chars: "wgnYEbB", rows: [1, 8], cols: [5, 24] }, eyes: { chars: "E", to: "Y" }, glow: { e: "#ffffff", s: CY2 }, top: [13, -7],
    gear: { chars: "XeuUxq", rows: [0, 31], cols: [23, 29] },
    work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
  };
  const zig = (pts, c) => { const d = []; for (let i = 0; i + 3 < pts.length; i += 2) { const [x0, y0, x1, y1] = pts.slice(i, i + 4), n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1; for (let k = 0; k <= n; k++) d.push(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n)); } return ["dots", c, ...d]; };
  // Idle: the coil on his back hums and throws a little arc to the staff's sphere over his head.
  IDLE[NAME] = idleOf([
    { recolor: { e: CY }, ms: 160 },
    { recolor: { e: "#ffffff" }, vfx: [zig([3, 0, 7, -2, 11, -1, 15, -3], CYD)], ms: 90 },
    { recolor: { e: "#ffffff" }, glow: 1, vfx: [zig([3, 0, 8, -3, 13, -1, 18, -4, 22, -1, 26, 1], CY), zig([4, 1, 9, -1, 15, -3, 20, -1, 25, 0], VIO)], lamp: { x: 15, y: 0, r: 10, c: CY }, ms: 90 },
    { recolor: { e: CY2 }, vfx: [zig([3, 0, 9, -2, 15, -1, 21, -3, 26, 1], CY2)], ms: 80 },
    { fx: [["spark", 26, 5, CY2]], ms: 200 },
    { blink: 1, ms: 130 }, { head: [0, -1], ms: 300 },
  ]);
  // Attack, chain lightning: he plants the staff, the coil charges, an arc jumps coil to sphere and
  // out across the tile, forking three times to the ground.
  ACTIONS[NAME] = [
    { gear: [0, 1], ms: 180 },
    { recolor: { e: CY }, vfx: [["ring", 3, 1, 4, 2, CYD, true]], ms: 120 },
    { recolor: { e: "#ffffff" }, glow: 1, vfx: [["ring", 3, 1, 6, 4, CY, true], zig([3, 0, 8, -3, 13, -1, 18, -4, 22, -1, 26, 1], CY)], lamp: { x: 15, y: 0, r: 10, c: CY }, ms: 90 },
    { recolor: { e: "#ffffff" }, glow: 1, vfx: [zig([29, 1, 33, 6, 38, 4, 44, 16, 48, 14], CY2), zig([29, 2, 34, 8, 40, 11, 44, 17], VIO)], lamp: { x: 34, y: 12, r: 12, c: CY }, ms: 70 },
    { recolor: { e: "#ffffff" }, glow: 1, vfx: [zig([29, 1, 33, 6, 38, 4, 44, 16, 48, 14, 53, 20, 57, 18, 61, 27, 60, 34], CY2), zig([44, 16, 46, 24, 43, 34], CY), zig([53, 20, 52, 27, 54, 34], VIO), ["burst", 43, 35, 3, CY], ["burst", 60, 35, 4, CY2]], lamp: { x: 46, y: 20, r: 16, c: CY }, ms: 90 },
    { recolor: { e: CY2 }, vfx: [zig([29, 1, 33, 6, 38, 4, 44, 16, 48, 14, 53, 20, 57, 18, 61, 27], CYD), ["burst", 54, 35, 3, VIO], ["dots", CY2, 42, 33, 45, 32, 59, 33, 62, 32]], ms: 110 },
    { vfx: [["dots", CYD, 43, 34, 54, 34, 60, 34], ["dots", "#7a8496", 43, 31, 54, 30, 60, 31]], ms: 220 },
    { fx: [["spark", 26, -2, CY2]], ms: 200 },
    { blink: 1, ms: 140 }, { ms: 300 },
  ];
}
// Era V. The Arc Savant's own clips. Who he is, in every clip: quick, curious and a little too pleased
// with his own sparks; the coil on his back is his mood (cyan at work, white when it fires, amber when
// he is stopped, dark when he sleeps), and static keeps getting into his crest. The tesla fork is in his
// hand when he works it (action, idle, search, threat, web, done, fail, stumble, dance, fly); every
// other clip has it stood upright beside him ("bare"), and the clips that speak to you turn him
// three-quarters to you ("front"). His crew run a small bench lab beside him: Volt, a lab rat, runs
// the generator wheel; Medusa, a jellyfish in a bell jar, lights up with the current; Ohm, a
// tesla-ball bot, rolls about throwing little arcs.
{
  const NAME = "Arc Savant";
  const { CY, CY2, CYD, MAG, RED, GREEN, WHITE, INK, AMBER, SPARK, P, bang, smoke, bits, check, battery, ask } = TK;
  const VIO = "#b48aff", GLASS = "#9ac8d8", COP = "#3a6aff", BRASS = "#d8a838", SOOT = "#3a3a42";
  // The fork in his hand: the page checks it is the same in every frame that shows it.
  WEAPONS[NAME] = { name: "tesla fork", chars: "XeuUx", cols: [23, 29], pivot: [26.5, 15.5], angle: -90 };

  // His arms: a lab-coat sleeve and a rubber glove; `up` shows the palm. A drawn arm takes the hanging one's place.
  const arm = (sx, sy, drop) => (x, y, up) => ({ drop, draw: [["sleeve", sx, sy, x, y, "labCoat", null, 1], ["glove", x, y, "rubber", up]] });
  const LH = arm(6, 11, [{ chars: "L", rows: [12, 17], cols: [5, 7] }, { chars: "q", rows: [18, 20], cols: [5, 6] }]);
  const RH = arm(18, 11, [{ chars: "L", rows: [12, 18], cols: [17, 19] }, { chars: "q", rows: [19, 20], cols: [18, 19] }]);
  // The fork stood upright beside him where he holds it, when his hand is free.
  const STAND = { draw: [["weapon", 26.5, 15.5, -90]] };
  const BARE = { side: "bare", ...STAND }, FRONT = { side: "front", ...STAND };
  const RESTL = [6, 19], RESTR = [18, 19];
  const TAP = { rows: [25, 35], cols: [13, 20], dy: -1 };
  const COIL = (c) => ({ recolor: { e: c } });
  const LENS = (c) => ({ recolor: { n: c } });
  const FOLD = { lh: [14, 15], rh: [10, 15] };
  const zig = (pts, c) => { const d = []; for (let i = 0; i + 3 < pts.length; i += 2) { const [x0, y0, x1, y1] = pts.slice(i, i + 4), n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1; for (let k = 0; k <= n; k++) d.push(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n)); } return ["dots", c, ...d]; };
  // Static in his crest: sparks round the top of his head.
  const frizz = (k, c = CY2) => ["dots", c, ...[[6, 0], [9, -1], [12, 0], [7, 2], [14, -1], [10, 1]].filter((_, i) => (i + k) % 2 === 0).flat()];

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
  const ARC = (c = CY) => zig([24, 1, 25, 0, 26, 2, 27, 0, 28, 1, 29, 1], c); // the arc between the prongs

  RUN[NAME] = { back: { rows: [25, 35], cols: [7, 12] }, front: { rows: [25, 35], cols: [13, 20] }, top: 24, dust: [8, 17], extra: { side: "bare", ...RH(21, 15) } };

  // Done: the fork planted, the coil fires and the arc draws a green check in the air; he pushes his
  // goggles up and grins.
  DONE[NAME] = [
    { gear: [0, 1], ms: 160 },
    { ...COIL(WHITE), glow: 1, vfx: [zig([3, 0, 9, -3, 15, -1, 21, -4, 26, 0], CY)], ms: 100 },
    { ...COIL(WHITE), vfx: [zig([27, -1, 29, -4, 31, -2], GREEN)], ms: 100 },
    { ...COIL(CY2), vfx: [check(28, -3), ["dots", CY2, 26, -2, 33, -8]], lamp: { x: 28, y: -4, r: 8, c: GREEN }, ms: 260 },
    F({ lh: [12, 2], vfx: [check(28, -3, "#b8ffd8")], ...LENS(CY2), ms: 300 }),
    F({ lh: [12, 1], blink: 1, ms: 160 }),
    { ms: 260 },
  ];

  // Sleep: arms folded, chin down, the coil gone dark; now and then a spark snores out of his crest.
  SLEEP[NAME] = [
    F({ view: BARE, ...FOLD, head: [0, 2], ...COIL(CYD), fx: [["zs", 21, -2, CYD]], ms: 1400 }),
    F({ view: BARE, ...FOLD, head: [0, 2], ...COIL(CYD), vfx: [frizz(0, CYD)], fx: [["zs", 21, -2, CYD], ["z", 24, -7, CY]], ms: 1400 }),
    F({ view: BARE, ...FOLD, head: [0, 2], band: 1, ...COIL(CYD), ms: 700 }),
  ];

  // Approval: turned to you, a finger up, bouncing; the coil flashes and a "!" crackles over him.
  APPROVAL[NAME] = [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [20, 4], ...COIL(k % 2 ? WHITE : RED), dy: k % 2 ? -1 : 0,
    vfx: [bang(21, -8, k % 2 ? WHITE : RED), frizz(k)], ...(k % 2 ? {} : { lamp: { x: 4, y: 1, r: 6, c: RED } }), ms: 200 }));

  // Search: lenses lit, a pulse sent out from the fork in rings until something rings back.
  SEARCH[NAME] = [0, 1, 2, 3].map((k) => ({ ...LENS(CY2), head: [1, 0], vfx: [["ring", 27, 1, 3 + k * 3, 2 + k * 2, k % 2 ? CYD : CY, false], ARC()], ms: 200 }))
    .concat([{ ...LENS(GREEN), head: [1, 1], vfx: [ARC(GREEN), zig([28, 2, 30, 14, 29, 24, 31, 34], GREEN), ["ring", 31, 34, 2, 1, GREEN, false]], fx: [["bang", 18, -6, GREEN]], ms: 380 }]);

  // Fail: the coil overloads; a bang, soot, his crest blown up black, a cough of smoke.
  FAIL[NAME] = [
    { ...COIL(WHITE), glow: 1, vfx: [zig([3, 0, 1, -4, 5, -6], WHITE), frizz(0, WHITE)], ms: 100 },
    { ...COIL(MAG), vfx: [["burst", 3, 1, 5, AMBER]], lamp: { x: 3, y: 1, r: 10, c: AMBER }, ms: 100 },
    { recolor: { e: SOOT, w: "#6a6670" }, head: [0, 1], vfx: [smoke(3, -2, 2), frizz(1, SPARK)], ms: 300 },
    { recolor: { e: SOOT, w: "#6a6670" }, head: [0, 1], band: 1, vfx: [smoke(4, -5), ["dots", SOOT, 8, -1, 12, -2, 15, 0]], ms: 500 },
    { recolor: { e: SOOT, w: "#6a6670" }, head: [0, 1], blink: 1, vfx: [["puff", 25, 5, 1]], ms: 700 },
  ];

  // Hello: turned to you, a quick wave, a spark jumping off his fingertips.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 140 },
    { view: FRONT, lh: [3, 6, 1], in: 1, ms: 160 },
    { view: FRONT, lh: [1, 5, 1], vfx: [["dots", CY2, 0, 2, -1, 3]], ms: 160 },
    { view: FRONT, lh: [3, 6, 1], ms: 160 },
    { view: FRONT, lh: [1, 5, 1], ...COIL(WHITE), vfx: [["dots", CY2, 0, 2, 1, 1]], ms: 160 },
    { view: FRONT, in: 1, blink: 1, ms: 140 }, { view: FRONT, ms: 400 },
  ]).frames;

  // Little props.
  const bulb = (x, y, on) => pix(x, y, [".yyy.", "yyyyy", "yyyyy", ".yyy.", ".ggg."], { y: on ? "#fff1a8" : "#5a5a48", g: "#9aa4b0" });
  const scope = (x, y, k) => [...pix(x, y, ["kkkkkkk", "k.....k", "k.....k", "k.....k", "kkkkkkk"], { k: "#2c2c34" }),
    ["dots", GREEN, ...[0, 1, 2, 3, 4].flatMap((i) => [x + 1 + i, y + 1 + [1, 0, 1, 2, 1][(i + k) % 5]])]];
  const beaker = (x, y, k) => [...pix(x, y, ["g...g", "g...g", "gLLLg", "ggggg"], { g: GLASS, L: "#6aff8a" }), ["dots", "#c8ffd8", x + 1 + (k % 3), y - 1 - (k % 2), x + 3 - (k % 2), y - 2]];
  const board = (x, y, n) => [...pix(x, y, ["bbbbbbbbbb", "b........b", "b........b", "b........b", "b........b", "bbbbbbbbbb"], { b: "#6a4a2a" }),
    ["dots", WHITE, ...[[x + 1, y + 1, x + 2, y + 1, x + 4, y + 1], [x + 1, y + 2, x + 3, y + 2, x + 4, y + 2, x + 6, y + 2], [x + 2, y + 3, x + 3, y + 3, x + 5, y + 3, x + 7, y + 3], [x + 1, y + 4, x + 4, y + 4, x + 5, y + 4]].slice(0, n).flat()]];
  const capacitor = (x, y) => pix(x, y, ["..tt..tt..", "cccccccccc", "cCCCCCCCCc", "cCssCCssCc", "cccccccccc"], { t: "#c8d0da", c: "#2c4a7a", C: "#3a6aaa", s: CY });
  const watch = (x, y, k) => [...pix(x, y, ["..b..", ".www.", "wwwww", "ww.ww", "wwwww", ".www."], { b: BRASS, w: k ? "#ff9aa4" : BRASS }), ["dots", INK, x + 2, y + 2, x + 2, y + 3, ...(k ? [x + 3, y + 3] : [x + 1, y + 3])]];
  const siren = (k) => [["dots", k ? RED : COP, 2, -4, 3, -4, 2, -3, 3, -3], ["dots", k ? COP : RED, 22, -4, 23, -4, 22, -3, 23, -3]];
  const iron = (x, y, k) => [["trail", x, y, x + 4, y + 3, "#9aa4b0"], ["dots", k % 2 ? WHITE : SPARK, x + 5, y + 4], ...(k % 2 ? [["dots", "#c8d0da", x + 5, y + 2, x + 6, y]] : [])];
  const pcb = (x, y, n) => [...pix(x, y, ["gggggg", "gyggyg", "gggggg"], { g: "#2a6a3a", y: BRASS }), ["dots", CY2, ...Array.from({ length: n }, (_, i) => [x + i, y + 1]).flat()]];

  // His crew, a bench lab beside him: Volt the rat runs the generator wheel; two adds Medusa, a
  // jellyfish in a bell jar that lights with the current; three adds Ohm, a tesla-ball bot rolling
  // about and throwing little arcs.
  const wheel = (cx, cy, f) => [["ring", cx, cy, 5, 5, "#9aa4b0", false], ...[0, 1, 2].map((i) => {
    const a = ((f + i * 2.67) * Math.PI) / 4;
    return ["trail", cx, cy, Math.round(cx + 4 * Math.cos(a)), Math.round(cy + 4 * Math.sin(a)), "#5a6472"];
  }), ...pix(cx - 1, cy + 5, ["kkk", "k.k", "k.k"], { k: "#5a6472" })];
  const rat = (x, y, k) => pix(x, y, k ? [".gg..", "ggggE", "t.k.k"] : [".gg..", "ggggE", "tk.k."], { g: "#b0b0bc", E: INK, t: "#e8a0b0", k: "#e8a0b0" });
  const jar = (x, y, f, lit) => [...pix(x, y, ["..ggg..", ".g...g.", "g.....g", "g.....g", "g.....g", "g.....g", "bbbbbbb"], { g: GLASS, b: BRASS }),
    ...pix(x + 2, y + 2 + (f % 2), ["jjj", "j.j"], { j: lit ? (f % 2 ? VIO : CY2) : "#6a5a8a" }), ...(lit ? [["dots", VIO, x + 2, y + 5 - (f % 2), x + 4, y + 5]] : [])];
  const ohm = (x, y, f) => [...pix(x, y, [".ccc.", "cCCCc", "cCwCc", ".ccc.", "..k.."], { c: "#7a8496", C: "#3a4a5a", w: CY2, k: INK }),
    zig([x + 2, y, x + 1, y - 3, x + 3, y - 5], f % 2 ? CY : VIO)];
  const bench = pix(33, 34, ["bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"], { b: "#6a4a2a" });
  const crew = (n, f) => {
    const out = [...bench, ...wheel(39, 27, f), ...rat(37, 30, f % 2), ["trail", 44, 31, 51, 31, f % 2 ? CY : CYD]];
    if (n >= 2) out.push(...jar(51, 26, f, 1));
    else out.push(["dots", CYD, 51, 31]);
    if (n === 3) out.push(...ohm([60, 57, 54, 51, 48, 51, 54, 57][f], 28, f));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => F({ view: BARE, ...FOLD,
    head: [1, 0], blink: f === 5 ? 1 : 0, ...COIL(f % 2 ? CY2 : CY), vfx: crew(n, f), fx: n === 3 && f === 2 ? [["note", 54, 18, CY]] : [], ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: a hand at his beak, sparks gathering in the crest until a bulb lights over him.
    think: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [19, 8], head: [0, -1], vfx: [frizz(k, k === 3 ? WHITE : CYD), ...(k === 3 ? bulb(10, -7, 1) : [])],
      fx: k < 3 ? [0, 1, 2].slice(0, k).map((i) => ["dot", 16 + i * 2, -3 - i]) : [], ms: k === 3 ? 420 : 320 })) },
    // Reading: a little scope in his hand, the wave running across it, lenses down to read.
    read: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ lh: [12, 15], head: [0, 1], ...LENS(CY2), vfx: scope(11, 10, k), blink: k === 3 ? 1 : 0, ms: k === 3 ? 160 : 320 })) },
    // Asking: palms up, a "?" made of lightning.
    question: { loop: true, frames: [
      F({ view: BARE, head: [1, 0], ms: 200 }),
      F({ view: BARE, lh: [3, 15, 1], rh: [21, 15, 1], head: [1, -1], vfx: [ask(20, -7, VIO), frizz(0)], ms: 300 }),
      F({ view: BARE, lh: [3, 14, 1], rh: [21, 14, 1], head: [1, -1], vfx: [ask(20, -7, CY), frizz(1)], ms: 300 }),
      F({ view: BARE, head: [1, -1], blink: 1, vfx: [ask(20, -7, VIO)], ms: 200 }),
    ] },
    // Listening: turned to you, a glove cupped at the side of his head, the coil humming low.
    listen: { loop: true, frames: [
      F({ view: FRONT, lh: [6, 5], vfx: [["arc", 6, 5, 2, 150, 210, CY, 1]], ms: 220 }),
      F({ view: FRONT, lh: [6, 5], ...COIL(CY2), vfx: [["arc", 6, 5, 3, 150, 210, CYD, 1]], ms: 220 }),
      F({ view: FRONT, lh: [6, 6], head: [0, 1], ms: 300 }),
    ] },
    // Speaking: turned to you, talking fast, a crackle with every word.
    speak: { loop: true, frames: [
      F({ view: FRONT, fx: [["talk", 21, -6, CY2]], vfx: [frizz(0)], ms: 140 }),
      F({ view: FRONT, ms: 110 }),
      F({ view: FRONT, rh: [21, 12, 1], fx: [["talk", 21, -6, CY2]], ms: 140 }),
      F({ view: FRONT, vfx: [frizz(1)], ms: 110 }),
      F({ view: FRONT, fx: [["talk", 21, -6, CY2]], ms: 140 }),
      F({ view: FRONT, ms: 260 }),
    ] },
    // Dancing: a jittery jig, the coil cycling colours and the fork throwing sparks on the beat.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ lh: [[3, 15], [5, 9], [3, 15], [6, 18]][k], gear: [0, k % 2], ...COIL([CY, VIO, MAG, GREEN][k]),
      head: [0, k % 2], dx: [0, 1, 0, -1][k], vfx: [ARC([CY, VIO, MAG, GREEN][k]), frizz(k)], fx: k === 1 ? [["note", 4, -4, VIO]] : [], ms: 190 })) },
    // Swallowing (a dropped file): a fizzing green beaker, down in one.
    swallow: keys(false, [
      { view: BARE, rh: [21, 15], vfx: beaker(20, 11, 0), ms: 240 },
      { view: BARE, rh: [21, 9], head: [0, -1], in: 1, vfx: beaker(20, 5, 1), ms: 400 },
      { view: BARE, rh: [20, 12], vfx: beaker(19, 8, 2), ms: 200 },
      { view: BARE, blink: 1, in: 1, vfx: [frizz(0, "#6aff8a")], ms: 200 }, { view: BARE, ...COIL(GREEN), ms: 300 },
    ]),
    // Preening: he pats his crest flat, and the static stands it right back up.
    preen: keys(false, [
      { view: BARE, rh: [12, 1], ms: 180 },
      { view: BARE, rh: [9, 1], ms: 180 },
      { view: BARE, rh: [12, 1], ms: 180 },
      { view: BARE, in: 1, vfx: [frizz(0, WHITE), frizz(1)], fx: [["spark", 10, -4, CY2]], ms: 220 },
      { view: BARE, blink: 1, ms: 300 },
    ]),
    // Startled: a zap; he jumps, the crest stands on end, the goggles flash.
    startle: { loop: false, frames: [
      F({ view: BARE, lh: [3, 9, 1], rh: [21, 9, 1], dy: -2, ...LENS(WHITE), vfx: [frizz(0, WHITE), frizz(1, WHITE)], fx: [["bang", 14, -8, SPARK]], ms: 100 }),
      F({ view: BARE, lh: [3, 9, 1], rh: [21, 9, 1], dy: -1, vfx: [frizz(0)], ms: 120 }),
      F({ view: BARE, head: [-1, 0], ms: 260 }),
      F({ view: BARE, head: [1, 0], ms: 200 }),
      F({ view: BARE, blink: 1, ms: 160 }), F({ view: BARE, ms: 300 }),
    ] },
    // Basking: recharging in the sun, eyes shut, the coil filling up white.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, ...FOLD, head: [-1, -1], blink: 1, ...COIL([CYD, CY, CY2, WHITE][k]),
      lamp: { x: 30, y: -6, r: 12, c: "#ffe08a" }, vfx: k === 3 ? [frizz(0, "#ffe08a")] : [], ms: 420 })) },
    // Threatening: the fork crackling between its prongs, the lenses red.
    threat: { loop: true, frames: [0, 1, 2].map((k) => ({ ...LENS(RED), ...COIL(k % 2 ? WHITE : CY), vfx: [ARC(k % 2 ? WHITE : CY2), zig([29, 1, 32, -2, 30, -5], k % 2 ? VIO : CY), frizz(k, RED)],
      fx: k === 1 ? [["vein", 12, -7, RED]] : [], lamp: { x: 27, y: 0, r: 7, c: CY }, ms: 200 })) },
    // Gaping: a yawn, the beak wide.
    gape: { loop: true, frames: [
      F({ view: BARE, head: [0, -1], blink: 1, ms: 300 }),
      F({ view: BARE, head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 6], cols: [18, 24], dy: 1 }], vfx: [["dots", INK, 19, 6, 20, 6, 21, 6]], ms: 600 }),
      F({ view: BARE, blink: 1, ms: 300 }),
      F({ view: BARE, ms: 400 }),
    ] },
    // Taking off: thrusters in his boots, the fork held upright.
    fly: { loop: true, frames: TK.rise([10, 16]).map((f, k) => P(COIL(k % 2 ? CY2 : CY), f)) },
    // Editing: soldering a little board, smoke off the iron, the trace lighting up along it.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [19, 15], head: [1, 2], ...LENS(CY2), vfx: [...pcb(22, 19, k + 2), ...iron(18, 15, k)], ms: 220 })) },
    // Planning: equations chalked on a little blackboard, line by line.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => F({ view: { side: "bare" }, rh: [21, 12], head: [1, 0], blink: k === 4 ? 1 : 0,
      vfx: board(22, 8, n), ms: k === 3 ? 420 : 280 })) },
    // A helper sent: a whistle, and Volt the lab rat scurries in from far off and hops into the wheel;
    // the wire lights green. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [20, 6], head: [1, -1], vfx: [...bench, ...wheel(39, 27, 0), ["arc", 21, 4, 3, -60, 60, CY, 1]], ms: 240 }),
      ...[60, 54, 48, 43].map((x, k) => F({ view: BARE, head: [1, 0], vfx: [...bench, ...wheel(39, 27, 0), ...rat(x, 31, k % 2)], ms: 140 })),
      F({ view: BARE, head: [1, 1], vfx: [...bench, ...wheel(39, 27, 1), ...rat(37, 29, 0)], ms: 200 }),
      F({ view: BARE, head: [1, 1], blink: 1, ...COIL(GREEN), vfx: [...bench, ...wheel(39, 27, 2), ...rat(37, 30, 1), ["trail", 44, 31, 51, 31, GREEN]], ms: 420 }),
    ] },
    // The web: the fork raised as an antenna, arcs to the sky and data running down.
    web: { loop: true, frames: [
      { gear: [0, -1], ms: 160 },
      { gear: [0, -1], vfx: [zig([26, -2, 25, -5, 27, -8], CY)], ms: 160 },
      { gear: [0, -1], vfx: [zig([26, -2, 28, -5, 26, -8], VIO), ["arc", 27, -3, 5, -130, -50, CYD, 1]], ms: 160 },
      { gear: [0, -1], ...COIL(CY2), vfx: bits(22, -6, 22, 10), ms: 160 },
      { gear: [0, -1], ...COIL(WHITE), vfx: bits(22, -6, 22, 10, 1), ms: 260 },
      { ms: 200 },
    ] },
    // Context nearly full: turned to you, a huge capacitor held up over his head, sinking a step at a time.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => F({ view: FRONT, lh: [6, -2 + n, 1], rh: [19, -2 + n, 1], head: [0, n >= 2 ? 1 : 0], band: n >= 2 ? 1 : 0,
      vfx: [...capacitor(8, -7 + n), ...battery(22, -10, n >= 2 ? 1 : 2)], ms: n === 3 ? 600 : 400 })) },
    // A tool failed and the job goes on: a stray arc bites his tail feathers; he jumps, pats it out, carries on.
    stumble: { loop: false, frames: [
      { ...COIL(WHITE), ms: 120 },
      { vfx: [zig([24, 2, 18, 8, 12, 14, 8, 22], WHITE)], dy: -1, fx: [["bang", 12, -6, AMBER]], ms: 110 },
      F({ lh: [5, 22], head: [-1, 0], vfx: [smoke(5, 24)], ms: 160 }),
      F({ lh: [6, 22], head: [-1, 0], ms: 140 }),
      { head: [0, -1], ...COIL(CY2), ms: 220 },
      { ms: 400 },
    ] },
    // Before he sleeps: a stretch, the beak open, arms folded and the coil running down.
    yawn: keys(false, [
      { view: BARE, ms: 160 },
      { view: BARE, lh: [3, 2], rh: [21, 2], head: [0, -1], in: 1, moves: [{ chars: "bB", rows: [6, 6], cols: [18, 24], dy: 1 }], vfx: [["dots", INK, 19, 6, 20, 6, 21, 6]], ms: 600 },
      { view: BARE, ...FOLD, in: 1, ...COIL(CYD), ms: 300 },
      { view: BARE, ...FOLD, head: [0, 2], ...COIL(SOOT), ms: 900 },
    ]),
    // The user stopped him: turned to you, a raised palm, the coil amber; one nod.
    stopped: keys(false, [
      { view: FRONT, ms: 100 },
      { view: FRONT, lh: [3, 8, 1], ...COIL(AMBER), in: 1, ms: 400 },
      { view: FRONT, lh: [3, 8, 1], ...COIL(AMBER), head: [0, 1], ms: 220 },
      { view: FRONT, lh: [3, 8, 1], ...COIL(AMBER), ms: 400 },
      { view: FRONT, in: 1, ms: 700 },
    ]),
    // Out of turns until the plan resets: arms folded, the coil charging a bar at a time, a boot tapping.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, ...FOLD, head: [1, 1], legs: k % 2 ? [TAP] : [],
      ...COIL(k % 2 ? CY : CYD), vfx: battery(8, -6, 1 + Math.floor(k / 2)), blink: k === 5 ? 1 : 0, ms: 320 })) },
    // The checks passed: turned to you, both fists up, lightning fireworks in green and cyan.
    celebrate: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [3, 3], rh: [20, 3], ...COIL(GREEN), in: 1, vfx: [check(12, -6)], ms: 200 },
      { view: FRONT, lh: [3, 2], rh: [20, 2], ...COIL(WHITE), vfx: [check(12, -6, "#b8ffd8"), zig([4, -2, 2, -6, 5, -9], CY2), frizz(0, GREEN)], ms: 200 },
      { view: FRONT, lh: [3, 3], rh: [20, 3], ...COIL(GREEN), vfx: [["burst", 20, -6, 3, GREEN], ["dots", GREEN, 3, 2, 24, 4, 7, -1, 19, 0]], fx: [["note", 24, -8, GREEN]], ms: 220 },
      { view: FRONT, lh: [3, 2], rh: [20, 2], vfx: [["burst", 6, -5, 3, CY], frizz(1)], ms: 220 },
      { view: FRONT, in: 1, ...COIL(CY2), ms: 400 },
    ]),
    // The checks failed: sirens. The fork goes behind his back, he looks at the ceiling and whistles,
    // the static in his crest giving him away.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: { side: "bare" }, head: k ? [-1, -1] : [1, 0], ...COIL(k % 2 ? COP : RED), vfx: [...siren(k % 2), ...(k % 2 ? [frizz(k)] : [])],
      lamp: { x: k % 2 ? 0 : 28, y: 4, r: 10, c: k % 2 ? COP : RED }, fx: k === 0 ? [["bang", 12, -8, RED]] : k % 2 ? [["note", 6, -4, WHITE]] : [], ms: 200 })) },
    // An answer about to run out of time: turned to you, a brass stopwatch held up, a boot tapping.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [21, 7], legs: k % 2 ? [TAP] : [],
      vfx: [...watch(19, 0, k % 2), bang(27, -8, k % 2 ? RED : AMBER)], ...COIL(k % 2 ? RED : AMBER), ms: 200 })) },
    // His lab crew at work beside him: Volt, then Medusa, then Ohm.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = TK.bird("neophron");
  HEADS[NAME] = { rows: [
    "..w.w....", ".wgnngnw.", "wwwYYYY..", "wwYEYbbbB", ".wwYYbb..", "...wYw...",
  ], pal: { w: "#ece6da", g: BRASS, n: CY, Y: "#f0c040", E: "#2a1a10", b: "#b8b0a0", B: "#141218" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
