// Era V. The Plasma Ronin, a bearded vulture: his body, his plasma katana and his views.
{
  const G = (lines) => lines.map((s) => { if (s.length > 30) throw new Error("width " + s.length + " " + s); s = s.padEnd(30, "."); return (s.replace(/\.+$/, "").match(/(.)\1*/g) ?? []).map((m) => (m.length > 1 ? m.length : "") + m[0]).join(" "); });
  const CY = "#3ae0ff", CY2 = "#d2fbff", CYD = "#1a8aa8";
  Object.assign(RAMPS, {
    rustF: ["#6a2410", "#a8441a", "#d4702a", "#f0a24e"],
    lacq: ["#3a0e14", "#6a1820", "#9a2830", "#c8443e"],
    creamH: ["#b8a080", "#e0ccaa", "#f4e8d0", "#fffaf0"],
  });
  const NAME = "Plasma Ronin";
  const FRONT = [
    ".............l.....l.......w..",
    "............kkl...lkk.....Ww..",
    "..........kkkkklLlkkk.....Ww..",
    "........nnyyyyyyyyyyyyy...Ww..",
    ".......nynHHHHHHHmEHbb....Ww..",
    ".......nnyHHHHHHmmmmbbbbbbWw..",
    "........nnoHHHHHHddbbbbbBBWw..",
    "..........ooooHHdddd....B.Ww..",
    "..........oooooo.dd.......Ww..",
    "..ccccc.FFFFFFFFF.ccccc...Ww..",
    "FFSSSSSaccccccccccaSSSS...Ww..",
    "F.QQQQQaDDDDssDDDDaQQQQ...Ww..",
    ".FSSSSSaDDDDssDDDDaSSSS...Ww..",
    "F.QQQQQaDDDDDDDDDDaeeee...Ww..",
    ".SSSSSSaDDDDDDDDDD..aa..TTTTT.",
    ".eeeeeeauuuuuuuuuu..vvvvqqqq..",
    ".....vv.RRRRRrRRRR..vvvvqqqq..",
    ".....aaKKKKKKKKKKKK.......xx..",
    ".....vvjjjjjjjjjjjj.......xx..",
    ".....qqKKK.KKKK.KKK.......XX..",
    ".....qqhhhhhhhhhhhh...........",
    "....ZZhhhhhhhhhhhhhh..........",
    "...ZzZhhhhhhh.hhhhhhh.........",
    "..ZzZ.hhhphhh.hhhhhhh.........",
    ".ZzZ..hhhhhh..hhphhhh.........",
    ".ZZ...hhhhhh..hhhhhh..........",
    ".......GGGGG...GGGGG..........",
    ".......gGgGg...gGgGg..........",
    ".......gsgGg...gGgsg..........",
    ".......gGgGg...gGgGg..........",
    ".......gsgGg...gGgsg..........",
    ".......gGgGg...gGgGg..........",
    ".......fffff...fffff..........",
    "......ffffff..ffffff..........",
    "......fffffft.fffffft.........",
    ".....tttttttt.tttttttt........",
  ];
  const BARE = [
    ".............l.....l..........",
    "............kkl...lkk.........",
    "..........kkkkklLlkkk.........",
    "........nnyyyyyyyyyyyyy.......",
    ".......nynHHHHHHHmEHbb........",
    ".......nnyHHHHHHmmmmbbbbbb....",
    "........nnoHHHHHHddbbbbbBB....",
    "..........ooooHHdddd....B.....",
    "..........oooooo.dd...........",
    "..ccccc.FFFFFFFFF.cccc........",
    "FFSSSSSaccccccccccaSSS........",
    "F.QQQQQaDDDDssDDDDaQQQ........",
    ".FSSSSSaDDDDssDDDDaSSS........",
    "F.QQQQQaDDDDDDDDDDaeee........",
    ".SSSSSSaDDDDDDDDDD..aa........",
    ".eeeeeeauuuuuuuuuu..aa........",
    ".....vv.RRRRRrRRRR..vv........",
    ".....aaKKXKKKKKKKKK.vv........",
    ".....vvjxjjjjjjjjjj.vv........",
    ".....qqxKK.KKKK.KKK.qq........",
    ".....qThhhhhhhhhhhh.qq........",
    "....ZZhhhhhhhhhhhhhh..........",
    "...ZzZhhhhhhh.hhhhhhh.........",
    "..ZzZ.hhhphhh.hhhhhhh.........",
    ".ZzZ..hhhhhh..hhphhhh.........",
    ".ZZ...hhhhhh..hhhhhh..........",
    ".......GGGGG...GGGGG..........",
    ".......gGgGg...gGgGg..........",
    ".......gsgGg...gGgsg..........",
    ".......gGgGg...gGgGg..........",
    ".......gsgGg...gGgsg..........",
    ".......gGgGg...gGgGg..........",
    ".......fffff...fffff..........",
    "......ffffff..ffffff..........",
    "......fffffft.fffffft.........",
    ".....tttttttt.tttttttt........",
  ];
  const FACE = [
    ".......nnHHHHHHHHHHHHnn.......",
    ".......nyHHEmHbbHmEHHyn.......",
    ".......nnHHmmbbbbmmHHnn.......",
    ".........oHHdbbBbdHHo.........",
    "..........ooddBBddoo..........",
  ];


  WARRIORS.push({
    name: NAME, species: "Bearded vulture", waist: 20, era: 5,
    regions: {
      l: flat(CY), L: flat(CY2), k: "chrome", n: "carbon", y: { ramp: "lacq", tone: 2 }, H: "creamH", m: "black", E: flat("#e8402e"), b: "ash", B: { ramp: "slate", tone: 1 },
      d: flat("#1a1820"), o: "rustF", F: "lacq", S: "lacq", c: "chrome", Q: "black", e: flat(CY), D: "carbon", u: flat("#c8443e"), A: "chrome", s: flat(CY), a: "carbon", v: "chromeD", q: "steel",
      R: { ramp: "lacq", tone: 1 }, r: flat(CY), K: "carbon", j: flat("#c8443e"), h: "indigo", p: { ramp: "indigo", tone: 0 }, G: "chrome", g: "chromeD", f: "black", t: "carbon",
      W: flat(CY), w: flat(CY2), T: "chrome", x: "lacq", X: "chrome", Z: "black", z: flat(CYD),
    },
    lamp: { x: 26, y: 9, r: 6, c: CY },
    marks: [[9, 21, 9, 25, "p"], [17, 22, 17, 25, "p"]],
    glints: [[12, 3, "k"]],
    rows: G(FRONT),
    views: { bare: G(BARE), front: G([...BARE.slice(0, 4), ...FACE, ...BARE.slice(9)]) },
  });
  ANIM[NAME] = {
    head: { chars: "lLknyHmEbBdo", rows: [0, 8], cols: [6, 25] }, eyes: { chars: "E", to: "m" }, glow: { W: CY2, w: "#ffffff", s: CY2, e: CY2 }, top: [13, -7],
    gear: { chars: "WwTqxXv", rows: [0, 19], cols: [20, 29] },
    work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
  };
  // Idle: the blade hums, he lifts it to the light and a pulse runs up the edge.
  IDLE[NAME] = idleOf([
    { gear: [0, -1], ms: 160 },
    { gear: [0, -1], recolor: { W: CY2, w: "#ffffff" }, vfx: [["dots", CY2, 28, 4]], ms: 110 },
    { gear: [0, -1], recolor: { W: CY2 }, vfx: [["dots", CY2, 28, 2]], ms: 110 },
    { gear: [0, -1], vfx: [["dots", "#ffffff", 28, 0], ["dots", CY, 27, -1, 29, -1]], ms: 120 },
    { ms: 260 },
    { blink: 1, ms: 130 },
    { ms: 300 },
  ]);
  WEAPONS[NAME] = { name: "plasma katana", chars: "WwTxX", cols: [24, 28], pivot: [26.5, 15.5], angle: -90 };
  // Gear: the drawn arm and blade come off; a sleeve from the shoulder, the katana at the hand, a fist.
  const ARM = { side: "bare", drop: { chars: "avq", rows: [13, 20], cols: [20, 21] } };
  const cut = (hx, hy, ang) => ({ ...ARM, draw: [["sleeve", 19, 11, hx, hy, "carbon", null, 1], ["weapon", hx, hy, ang], ["fist", hx, hy, "steel"]] });
  const line = (x0, y0, x1, y1, c) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1, d = []; for (let i = 0; i <= n; i++) d.push(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n)); return ["dots", c, ...d]; };
  const ghost = (x0, x1) => [10, 14, 18, 22, 26, 30].map((y, i) => ["trail", x0 + (i % 2), y, x1, y, i % 2 ? CYD : CY]);
  // Attack, the iaijutsu: a breath with the blade low, he breaks into light, reappears across the
  // tile mid-cut, the cut hangs in the air a beat and splits, and he walks back to sheathe it.
  ACTIONS[NAME] = [
    { ...cut(19, 19, 160), head: [0, 1], recolor: { W: CYD, w: CY }, ms: 260 },
    { ...cut(19, 19, 160), head: [0, 1], recolor: { W: CY2, w: "#ffffff" }, lamp: { x: 22, y: 22, r: 8, c: CY }, ms: 120 },
    { ...cut(19, 19, 160), dissolve: [0.45, CY], ms: 70 },
    { ...cut(25, 12, 0), dx: 18, dissolve: [0.2, CY2], vfx: ghost(4, 20), ms: 60 },
    { ...cut(25, 12, -20), dx: 22, vfx: [["arc", 30, 18, 16, -80, 55, CY2, 3], ...ghost(10, 22)], lamp: { x: 34, y: 12, r: 12, c: CY }, ms: 90 },
    { ...cut(24, 16, 40), dx: 22, vfx: [line(44, 13, 63, 13, "#ffffff"), line(46, 14, 63, 14, CY), ["arc", 30, 18, 16, 20, 60, CY, 2]], ms: 140 },
    { ...cut(24, 16, 40), dx: 22, vfx: [line(46, 11, 63, 11, CY), line(48, 16, 63, 16, CYD), ["burst", 56, 13, 4, CY]], ms: 120 },
    { ...cut(24, 17, 60), dx: 22, vfx: [["trail", 40, 10, 63, 10, CYD], ["trail", 44, 17, 63, 17, CYD], ["dots", CY2, 52, 8, 58, 19, 61, 12]], ms: 180 },
    { dx: 11, side: "bare", band: 1, ms: 110 },
    { side: "bare", ms: 140 },
    { side: "bare", recolor: { z: CY2 }, fx: [["note", 3, 14, CY]], vfx: [["dots", "#ffffff", 9, 17, 8, 18]], ms: 200 },
    { ms: 400 },
  ];
}
// Era V. The Plasma Ronin's own clips. Who he is, in every clip: calm, spare and exact; he says little,
// bows often, and lets the blade speak (its plasma brightens with his focus and sputters when he
// fails). The katana is in his hand only when he uses it (action, idle, search, read is not one, threat,
// edit, web, fail, stumble, dance, startle, run, fly); every other clip has it sheathed at his left hip
// ("bare"), and the clips that speak to you turn him three-quarters to you ("front"). His crew keep a
// small zen garden beside him: Hachi, a shiba-bot, rakes the gravel; Orizuru, a paper-crane drone,
// carries a lantern overhead; Koi, a hologram fish, swims a slow ring over its stone basin.
{
  const NAME = "Plasma Ronin";
  const { CY, CY2, CYD, MAG, RED, GREEN, WHITE, INK, AMBER, SPARK, P, bang, smoke, bits, check, battery, ask } = TK;
  const LACQ = "#c8443e", PETAL = "#ffb7c8", STONE = "#8a8a94", STONE2 = "#b8b8c0", COP = "#3a6aff";

  // His arms: a carbon sleeve and a steel glove; `up` shows the palm. A drawn arm takes the hanging one's place.
  const arm = (sx, sy, drop) => (x, y, up) => ({ drop, draw: [["sleeve", sx, sy, x, y, "carbon", null, 1], ["glove", x, y, "steel", up]] });
  const LH = arm(5, 12, { chars: "avq", rows: [16, 20], cols: [5, 6] });
  const RH = arm(19, 11, { chars: "avq", rows: [13, 20], cols: [20, 21] });
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const RESTL = [5, 19], RESTR = [20, 19];
  const TAP = { rows: [26, 35], cols: [13, 21], dy: -1 };
  // The katana drawn in his right hand at (hx, hy), its blade pointing at `ang` degrees.
  const K = (hx, hy, ang) => ({ side: "bare", drop: { chars: "avq", rows: [13, 20], cols: [20, 21] }, draw: [["sleeve", 19, 11, hx, hy, "carbon", null, 1], ["weapon", hx, hy, ang], ["fist", hx, hy, "steel"]] });
  const BLADE = (W, w = W) => ({ recolor: { W, w } });
  const DARK = { recolor: { W: "#2a3a44", w: "#3a4a54" } };
  const CREST = (c) => ({ recolor: { l: c, L: c } });
  const FOLD = { lh: [14, 15], rh: [10, 15] };
  const HILT = [8, 18]; // his right hand resting on the hilt at the left hip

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
  const petals = (k) => ["dots", PETAL, 4 + ((k * 5) % 22), -4 + ((k * 3) % 9), 12 + ((k * 7) % 18), 2 + ((k * 4) % 11), 26 - ((k * 3) % 14), -2 + ((k * 5) % 13)];

  RUN[NAME] = { back: { rows: [26, 35], cols: [5, 12] }, front: { rows: [26, 35], cols: [13, 21] }, top: 20, dust: [7, 17] };

  // Done: one flick to shake the plasma off the blade, it goes home in its scabbard with a click,
  // and a short bow; a green check over him.
  DONE[NAME] = [
    { ms: 160 },
    P(K(23, 13, -60), BLADE(CY2, WHITE), { ms: 110 }),
    P(K(24, 16, 40), { vfx: [["dots", CY2, 31, 23, 33, 26, 29, 27]], ms: 150 }),
    F({ view: BARE, rh: HILT, recolor: { z: CY2 }, vfx: [["dots", WHITE, 6, 18, 7, 17]], ms: 200 }),
    F({ view: BARE, rh: HILT, head: [0, 2], blink: 1, vfx: [check(25, -3)], ms: 420 }),
    F({ view: BARE, head: [0, 1], vfx: [check(25, -3, "#b8ffd8")], ms: 280 }),
    F({ view: BARE, ms: 240 }),
  ];

  // Sleep: standing asleep with his arms folded and his chin down, the crest dimmed to a glow.
  SLEEP[NAME] = [
    F({ view: BARE, ...FOLD, head: [0, 2], ...CREST(CYD), recolor: { l: CYD, L: CYD, E: "#5a1a14" }, fx: [["zs", 23, -2, CYD]], ms: 1400 }),
    F({ view: BARE, ...FOLD, head: [0, 2], ...CREST(CYD), fx: [["zs", 23, -2, CYD], ["z", 26, -7, CY]], ms: 1400 }),
    F({ view: BARE, ...FOLD, head: [0, 2], band: 1, ...CREST(CYD), ms: 700 }),
  ];

  // Approval: turned to you, one hand up, the crest flashing red with a "!".
  APPROVAL[NAME] = [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [21, 5, 1], ...CREST(k % 2 ? WHITE : RED),
    vfx: [bang(27, -8, k % 2 ? WHITE : RED)], ...(k % 2 ? {} : { lamp: { x: 16, y: 0, r: 6, c: RED } }), dy: k === 0 ? -1 : 0, ms: 200 }));

  // Search: the blade held up as a lantern, its light sweeping the ground until it finds the spot.
  const beam = (x) => [["trail", 27, 4, x, 34, CYD], ["dots", CY2, x, 34, x + 1, 34]];
  SEARCH[NAME] = [
    { head: [1, 1], ...BLADE(CY2), vfx: beam(22), lamp: { x: 22, y: 33, r: 5, c: CY }, ms: 220 },
    { head: [1, 1], ...BLADE(CY2), vfx: beam(26), lamp: { x: 26, y: 33, r: 5, c: CY }, ms: 220 },
    { head: [1, 1], ...BLADE(CY2), vfx: beam(31), lamp: { x: 31, y: 33, r: 5, c: CY }, ms: 220 },
    { head: [0, 1], ...BLADE(CY2), vfx: beam(28), lamp: { x: 28, y: 33, r: 5, c: CY }, ms: 220 },
    { head: [1, 1], ...BLADE(CY2, WHITE), vfx: [...beam(31), ["ring", 31, 34, 2, 1, GREEN, false]], fx: [["bang", 18, -6, GREEN]], ms: 380 },
  ];

  // Fail: the plasma sputters, flares once and goes out; he looks at the dead blade and lowers it.
  FAIL[NAME] = [
    { ...BLADE(CY2, WHITE), fx: [["spark", 28, -2, SPARK]], ms: 120 },
    { ...BLADE(CYD, CY), ms: 100 },
    { ...BLADE(WHITE), lamp: { x: 27, y: 6, r: 8, c: CY2 }, ms: 60 },
    { ...DARK, head: [1, 0], vfx: [smoke(28, -1)], ms: 320 },
    { ...DARK, head: [0, 2], gear: [0, 1], band: 1, ms: 500 },
    { ...DARK, head: [0, 2], gear: [0, 1], blink: 1, vfx: [["dots", "#7a8496", 28, -2, 27, -4, 28, -6]], ms: 800 },
  ];

  // Hello: turned to you, a short bow, then one hand raised.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 140 },
    { view: FRONT, head: [0, 2], blink: 1, ms: 320 },
    { view: FRONT, ms: 120 },
    { view: FRONT, lh: [3, 7, 1], in: 1, ms: 220 },
    { view: FRONT, lh: [2, 6, 1], ...CREST(CY2), ms: 240 },
    { view: FRONT, in: 1, ms: 400 },
  ]).frames;

  // Little props.
  const cup = (x, y) => pix(x, y, ["cccc", ".cc."], { c: "#5a7a6a" });
  const steam = (x, y, k) => ["dots", "#c8d0da", x + (k % 2), y, x + 1 - (k % 2), y - 2];
  const scroll = (x, y, k) => [...pix(x, y, ["rrrrrr", "p....p", "p....p", "p....p", "p....p", "rrrrrr"], { r: LACQ, p: CYD }),
    ["dots", CY, ...[0, 1, 2, 3].flatMap((i) => (i + k) % 4 === 3 ? [] : [x + 1, y + 1 + i, x + 2, y + 1 + i, x + 3 + (i % 2), y + 1 + i])]];
  const board = (x, y) => [...pix(x, y, ["ggggggggg", "g.g.g.g.g", "ggggggggg", "g.g.g.g.g", "ggggggggg"], { g: CYD })];
  const STONES = [[26, 31, WHITE], [24, 29, INK], [28, 29, WHITE], [30, 33, INK]];
  const block = (x, y) => pix(x, y, [".ssssssss.", "ssSSSSSSss", "sSsYYYYsSs", "ssssssssss"], { s: STONE, S: STONE2, Y: AMBER });
  const incense = (x, n) => [["trail", x, 34 - n, x, 34, "#7a5a3a"], ["dots", "#ff8a3a", x, 33 - n], ["dots", "#c8d0da", x, 31 - n, x + 1, 29 - n, x, 27 - n]];
  const glass = (x, y, k) => [...pix(x, y, ["wwwww", ".w.w.", "..w..", ".w.w.", "wwwww"], { w: "#d8c8a0" }),
    ["dots", "#f0d060", ...(k % 2 ? [x + 2, y + 3, x + 1, y + 3, x + 3, y + 3] : [x + 2, y + 1, x + 2, y + 3, x + 2, y + 2])]];
  const siren = (k) => [["dots", k ? RED : COP, 2, 2, 3, 2, 2, 3, 3, 3], ["dots", k ? COP : RED, 24, 2, 25, 2, 24, 3, 25, 3]];

  // His crew, a zen garden beside him: Hachi, a shiba-bot, rakes the gravel; two adds Orizuru, a paper
  // crane drone with a lantern; three adds Koi, a hologram fish circling over its stone basin.
  const SHIBA = { o: "#e8903a", w: "#f4e8d0", c: CY, t: "#e8903a", k: "#3a3e4a" };
  const shiba = (x, y, k, rake) => [...pix(x, y, [k ? "t....o.o" : ".t...o.o", k ? "tt..oooc" : "tt..oooc", ".oooooww", ".owwwoo.", k ? ".k.k.k.k" : "k.k.k.k."], SHIBA),
    ...(rake ? [["trail", x, y + 2, x - 3, y + 4, "#a87a40"], ["dots", "#9aa4b0", x - 5, y + 5, x - 4, y + 5, x - 3, y + 5]] : [])];
  const crane = (x, y, k) => [...pix(x, y, k ? ["......", "...ww.", "wwwwwwW", "w.c..w."] : ["w.....", "ww...w.", ".wwwwwW", "..c...."], { w: "#f4f0e6", W: LACQ, c: CY }),
    ["trail", x + 2, y + 4, x + 2, y + 6, "#9aa4b0"], ...pix(x + 1, y + 7, ["rr", "yy"], { r: LACQ, y: AMBER })];
  const koi = (x, y, right, k) => pix(x, y, right ? ["..oo...", "tooooow", ".t.o..."] : ["...oo..", "woooot", "...o.t."], { o: k % 2 ? "#ff9a5a" : "#ffb27a", w: WHITE, t: CY });
  const basin = pix(49, 31, ["sssssss", ".sCCCs.", ".sssss."], { s: STONE, C: CY });
  const gravel = [...pix(33, 34, ["gggggggggggggggggggggggggggggg"], { g: "#cfc8b8" }), ["dots", "#a8a090", 34, 33, 38, 33, 42, 33, 46, 33]];
  const lantern = pix(58, 24, ["..s..", "sssss", ".sYs.", ".sss.", "..s..", ".sss."], { s: STONE, Y: AMBER });
  const crew = (n, f) => {
    const out = [...gravel, ...lantern, ...shiba([38, 41, 44, 47, 50, 47, 44, 41][f], 29, f % 2, 1)];
    if (n >= 2) out.push(...crane([33, 37, 41, 45, 49, 45, 41, 37][f], [6, 4, 6, 4, 6, 4, 6, 4][f], f % 2));
    if (n === 3) {
      const a = (f * Math.PI) / 4, x = Math.round(50 + 6 * Math.cos(a)), y = Math.round(18 + 4 * Math.sin(a));
      out.push(...basin, ["trail", 52, 30, 52, 24, CYD], ...koi(x, y, Math.sin(a) < 0, f));
    }
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => F({ view: BARE, ...FOLD,
    head: [1, 0], blink: f === 5 ? 1 : 0, vfx: crew(n, f), fx: n === 3 && f === 2 ? [["note", 54, 8, CY]] : [], ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: eyes shut, a hand resting on the hilt, the crest brightening as the thought comes.
    think: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: HILT, head: [0, 1], blink: k < 3 ? 1 : 0, ...CREST([CYD, CY, CY2, WHITE][k]),
      fx: [0, 1, 2].slice(0, k).map((i) => ["dot", 18 + i * 2, -3 - i]), ms: k === 3 ? 420 : 360 })) },
    // Reading: a hologram scroll unrolled from his hand, the lines running past.
    read: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [22, 13], head: [1, 1], vfx: scroll(23, 4, k), blink: k === 3 ? 1 : 0, ms: k === 3 ? 160 : 360 })) },
    // Asking: the head tilts, both palms up, a "?".
    question: { loop: true, frames: [
      F({ view: BARE, head: [1, 0], ms: 200 }),
      F({ view: BARE, lh: [3, 15, 1], rh: [21, 15, 1], head: [1, -1], vfx: [ask(24, -7)], ms: 320 }),
      F({ view: BARE, lh: [3, 14, 1], rh: [21, 14, 1], head: [1, -1], vfx: [ask(24, -7)], ms: 320 }),
      F({ view: BARE, head: [1, -1], blink: 1, vfx: [ask(24, -7)], ms: 200 }),
    ] },
    // Listening: turned to you, a glove at the side of the helmet, still as a stone.
    listen: { loop: true, frames: [
      F({ view: FRONT, lh: [6, 5], vfx: [["arc", 6, 5, 2, 150, 210, CY, 1]], ms: 240 }),
      F({ view: FRONT, lh: [6, 5], vfx: [["arc", 6, 5, 3, 150, 210, CYD, 1]], ms: 240 }),
      F({ view: FRONT, lh: [6, 6], head: [0, 1], ms: 320 }),
    ] },
    // Speaking: turned to you, a few words at a time, a nod between them.
    speak: { loop: true, frames: [
      F({ view: FRONT, fx: [["talk", 22, -6, CY2]], ms: 180 }),
      F({ view: FRONT, ms: 140 }),
      F({ view: FRONT, head: [0, 1], ms: 160 }),
      F({ view: FRONT, fx: [["talk", 22, -6, CY2]], ms: 180 }),
      F({ view: FRONT, ms: 320 }),
    ] },
    // Dancing: a slow kata, the blade drawing arcs of light round him, petals in the air.
    dance: { loop: true, frames: [[21, 10, -120], [19, 12, -40], [18, 18, 30], [21, 10, -150]].map(([x, y, a], k) => P(K(x, y, a), {
      head: [0, k % 2], dx: [0, 1, 0, -1][k], vfx: [["arc", x, y, 12, a - 50, a, CYD, 1], petals(k)], fx: k === 1 ? [["note", 4, -4, CY]] : [], ms: 260 })) },
    // Swallowing (a dropped file): a cup of tea, steam off it, drunk in one slow sip.
    swallow: keys(false, [
      { view: BARE, rh: [22, 14], vfx: [...cup(21, 12), steam(22, 10, 0)], ms: 260 },
      { view: BARE, rh: [22, 9], head: [0, -1], vfx: [...cup(21, 7), steam(22, 5, 1)], in: 1, ms: 420 },
      { view: BARE, rh: [21, 11], vfx: cup(20, 9), ms: 200 },
      { view: BARE, blink: 1, in: 1, ms: 220 }, { view: BARE, ...CREST(CY2), ms: 300 },
    ]),
    // Preening: a cloth run up the blade, and it shines.
    preen: { loop: false, frames: [
      F({ lh: [24, 12], ms: 180 }),
      F({ lh: [24, 8], ...BLADE(CY2), vfx: [["dots", WHITE, 26, 9]], ms: 180 }),
      F({ lh: [24, 4], ...BLADE(CY2), vfx: [["dots", WHITE, 26, 5]], ms: 180 }),
      F({ ...BLADE(CY2, WHITE), fx: [["star", 28, -3, WHITE]], ms: 300 }),
      { ms: 400 },
    ] },
    // Startled: the blade is out before he knows it, then he looks round and settles.
    startle: { loop: false, frames: [
      P(K(22, 11, -80), BLADE(WHITE), { dy: -2, fx: [["bang", 14, -8, SPARK]], ms: 100 }),
      P(K(22, 11, -80), { dy: -1, head: [1, -1], ms: 160 }),
      P(K(22, 11, -80), { head: [-1, 0], ms: 260 }),
      P(K(22, 11, -80), { head: [1, 0], ms: 220 }),
      F({ view: BARE, rh: HILT, blink: 1, ms: 200 }), F({ view: BARE, ms: 300 }),
    ] },
    // Basking: chin up, eyes shut, petals drifting past in the sun.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, ...FOLD, head: [-1, -1], blink: 1, vfx: [petals(k)], lamp: { x: 30, y: -6, r: 12, c: "#ffe08a" }, ms: 420 })) },
    // Threatening: the blade levelled at you, the eye and the crest gone red.
    threat: { loop: true, frames: [0, 1, 2].map((k) => P(K(17, 13, -15), { recolor: { E: RED, l: RED, L: "#ff9aa4" },
      vfx: [["dots", k === 1 ? WHITE : CY2, 31, 9]], fx: k === 1 ? [["vein", 14, -7, RED]] : [], ms: 220 })) },
    // Gaping: a yawn, the beak wide.
    gape: { loop: true, frames: [
      F({ view: BARE, head: [0, -1], blink: 1, ms: 300 }),
      F({ view: BARE, head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [19, 25], dy: 1 }], vfx: [["dots", INK, 20, 6, 21, 6, 22, 6]], ms: 600 }),
      F({ view: BARE, blink: 1, ms: 300 }),
      F({ view: BARE, ms: 400 }),
    ] },
    // Taking off: thrusters in the greaves, the blade held upright.
    fly: { loop: true, frames: TK.rise([9, 17]) },
    // Editing: the blade's tip writes a glyph of light in the air, stroke by stroke.
    edit: { loop: true, frames: [[14, 16], [16, 16], [16, 13], [14, 13], [14, 16]].map(([x, y], k, all) => P(K(x, y, -45), {
      head: [1, 0], vfx: all.slice(1, k + 1).map(([px, py], i) => ["trail", all[i][0] + 11, all[i][1] - 11, px + 11, py - 11, CY2]), ms: k === 4 ? 420 : 240 })) },
    // Planning: a game board laid out of light on the ground, the stones set down one by one.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => F({ view: BARE, rh: [21, 17], head: [1, 2], blink: k === 4 ? 1 : 0,
      vfx: [...board(22, 29), ...STONES.slice(0, n).map(([x, y, c]) => ["dots", c, x, y])], ms: k === 3 ? 420 : 280 })) },
    // A helper sent: two fingers up, a call, and Hachi the shiba-bot runs in from far off and sits
    // by the gravel; his eye goes green. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [21, 6], head: [1, -1], vfx: [...gravel, ...lantern, ["arc", 22, 4, 3, -60, 60, CY, 1]], ms: 240 }),
      ...[58, 53, 48, 43].map((x, k) => F({ view: BARE, head: [1, 0], vfx: [...gravel, ...lantern, ...shiba(x, 29, k % 2, 0)], ms: 140 })),
      F({ view: BARE, head: [1, 1], vfx: [...gravel, ...lantern, ...shiba(40, 29, 0, 0)], ms: 200 }),
      F({ view: BARE, head: [1, 1], blink: 1, vfx: [...gravel, ...lantern, ...pix(40, 29, ["t....o.o", "tt..oooc", ".oooooww", ".owwwoo.", ".k.k.k.k"], { ...SHIBA, c: GREEN })], ms: 420 }),
    ] },
    // The web: the blade held up to the sky, the signal leaving its tip and data running down it.
    web: { loop: true, frames: [
      { gear: [0, -1], ms: 160 },
      { gear: [0, -1], vfx: [["arc", 27, -3, 4, -130, -50, CY, 1]], ms: 160 },
      { gear: [0, -1], vfx: [["arc", 27, -3, 6, -130, -50, CYD, 1]], ms: 160 },
      { gear: [0, -1], ...BLADE(CY2), vfx: bits(25, -6, 25, 8), ms: 160 },
      { gear: [0, -1], ...BLADE(CY2, WHITE), vfx: bits(25, -6, 25, 8, 1), ms: 260 },
      { ms: 200 },
    ] },
    // Context nearly full: turned to you, both hands up under a stone block that sinks a step at a time.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => F({ view: FRONT, lh: [6, -2 + n, 1], rh: [20, -2 + n, 1], head: [0, n >= 2 ? 1 : 0], band: n >= 2 ? 1 : 0,
      vfx: [...block(8, -7 + n), ...battery(23, -10, n >= 2 ? 1 : 2)], ms: n === 3 ? 600 : 400 })) },
    // A tool failed and the job goes on: the blade flickers out, a tap of the pommel, and it lights again.
    stumble: { loop: false, frames: [
      { ...BLADE(CY2), ms: 140 },
      { ...DARK, head: [1, 0], fx: [["bang", 14, -6, AMBER]], ms: 160 },
      F({ lh: [24, 18], ...DARK, ms: 120 }),
      F({ lh: [23, 18], ...BLADE(WHITE), vfx: [["dots", SPARK, 27, 17, 29, 18]], ms: 100 }),
      { ...BLADE(CY2), head: [0, -1], ms: 220 },
      { ms: 400 },
    ] },
    // Before he sleeps: a stretch with both arms up and the beak open, then arms folded, chin down.
    yawn: keys(false, [
      { view: BARE, ms: 160 },
      { view: BARE, lh: [3, 2], rh: [21, 2], head: [0, -1], in: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [19, 25], dy: 1 }], vfx: [["dots", INK, 20, 6, 21, 6, 22, 6]], ms: 600 },
      { view: BARE, ...FOLD, in: 1, ms: 300 },
      { view: BARE, ...FOLD, head: [0, 2], ...CREST(CYD), ms: 900 },
    ]),
    // The user stopped him: turned to you, a raised palm, the crest amber; one nod.
    stopped: keys(false, [
      { view: FRONT, ms: 100 },
      { view: FRONT, lh: [3, 8, 1], ...CREST(AMBER), in: 1, ms: 400 },
      { view: FRONT, lh: [3, 8, 1], ...CREST(AMBER), head: [0, 1], ms: 220 },
      { view: FRONT, lh: [3, 8, 1], ...CREST(AMBER), ms: 400 },
      { view: FRONT, in: 1, ms: 700 },
    ]),
    // Out of turns until the plan resets: arms folded, a stick of incense burning down beside him, a boot tapping.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, ...FOLD, head: [1, 1], legs: k % 2 ? [TAP] : [],
      vfx: incense(27, 9 - k), blink: k === 5 ? 1 : 0, ms: 320 })) },
    // The checks passed: turned to you, both fists up, the crest green, petals thrown into the air.
    celebrate: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [3, 3], rh: [21, 3], ...CREST(GREEN), in: 1, vfx: [check(12, -6)], ms: 200 },
      { view: FRONT, lh: [3, 2], rh: [21, 2], ...CREST(CY2), vfx: [check(12, -6, "#b8ffd8"), petals(1)], ms: 200 },
      { view: FRONT, lh: [3, 3], rh: [21, 3], ...CREST(GREEN), vfx: [petals(2), ["dots", GREEN, 3, 2, 24, 4, 7, -1, 19, 0]], fx: [["note", 25, -8, GREEN]], ms: 220 },
      { view: FRONT, lh: [3, 2], rh: [21, 2], vfx: [petals(3)], ms: 220 },
      { view: FRONT, in: 1, ...CREST(CY2), ms: 400 },
    ]),
    // The checks failed: sirens. He stands very straight, hand on the hilt, looking at nothing, and whistles.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, rh: HILT, head: k ? [-1, -1] : [1, 0], ...CREST(k % 2 ? COP : RED), vfx: siren(k % 2),
      lamp: { x: k % 2 ? 0 : 28, y: 4, r: 10, c: k % 2 ? COP : RED }, fx: k === 0 ? [["bang", 12, -8, RED]] : k % 2 ? [["note", 6, -4, WHITE]] : [], ms: 200 })) },
    // An answer about to run out of time: turned to you, an hourglass held up, a boot tapping.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [24, 7], legs: k % 2 ? [TAP] : [],
      vfx: [...glass(23, 0, k), bang(28, -8, k % 2 ? RED : AMBER)], ...CREST(k % 2 ? RED : AMBER), ms: 200 })) },
    // His garden crew at work beside him: Hachi, then Orizuru, then Koi.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = TK.bird("gypaetus");
  HEADS[NAME] = { rows: [
    "...l.l...", "..kkkkk..", ".yyyyyyy.", ".HHHmEHbb", ".oHmmmbbB", "...jHj...",
  ], pal: { l: CY, k: "#c8d0da", y: "#9a2830", H: "#f4e8d0", m: "#141218", E: "#e8402e", b: "#b8b0a0", B: "#4a4a58", o: "#d4702a", j: "#3a2a2a" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
