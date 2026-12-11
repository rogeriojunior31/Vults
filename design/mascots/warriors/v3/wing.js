// Era V. The Silicon Wing, a cinereous vulture, in the Neon Hacker's place: his body, his data dagger, his views and his clips.
{
  const G = (lines) => lines.map((s) => { if (s.length > 30) throw new Error("width " + s.length + " " + s); s = s.padEnd(30, "."); return (s.replace(/\.+$/, "").match(/(.)\1*/g) ?? []).map((m) => (m.length > 1 ? m.length : "") + m[0]).join(" "); });
  const GRN = "#7aff5a", GRN2 = "#d6ffc8", GRND = "#2a8a3a", RED = "#ff4a4a";
  Object.assign(RAMPS, {
    cinH: ["#1e1820", "#33283a", "#4c3e54", "#6a5a74"],
    violetC: ["#1e1428", "#2e1e40", "#44305c", "#5e4680"],
    techP: ["#14161c", "#20242c", "#2e333e", "#404756"],
  });
  const GR = {
 "FRONT": [
  "..........ffff................",
  ".........ffffffoo.............",
  "........fffffooooo............",
  "........fffffooogEonn.........",
  "........ffffffooooGnnnn.......",
  "........fFfffffoooqbbnn.......",
  "..XX.....Ffffff...BB.bn.......",
  ".XXXX.....FFfff......Bb.......",
  "XcXXX..wwwwwwww...............",
  "XcXcX.wwwwwwwwww..............",
  "XcXcO.uuueeeeuuu..............",
  "XcXcXuuuuuuuuueuaa............",
  "XcXcXuueuuuuuueuaaa...........",
  "XcXcXuueeeeuuueuaaa...........",
  "XGXcXuuuuueuuueu.aaa..........",
  "XcXcXuuuueeuuueu..aaJ.........",
  "XcXcXuuuuuuuuueu...hhh........",
  "XcXcXuuuuuuuuueu...hhh........",
  "XcXGXxxxxOxxxxxx...JJJ........",
  "XcXcXuuuuuuuuueu....kk........",
  "XcXcXuuuuuuuuueu....kk........",
  "XcXcGuuuuuuuuueu....kk........",
  "XcXG.uuuujj.uuuu....k.........",
  "XcG..eeeejj.eeee....k.........",
  "XG......jjj..jjj..............",
  "G.......jjj..jjj..............",
  "........OOO..OOO..............",
  "........jG....Gj..............",
  "........jjj..jjj..............",
  "........jjj..jjj..............",
  "........jjj..jjj..............",
  "........TT....TT..............",
  ".......TTTT..TTTT.............",
  "......TTTTTT.TTTTTT...........",
  ".....TT.TT.T.TT.TT.T..........",
  ".....C..C..CC..C..CC.........."
 ],
 "BARE": [
  "..........ffff................",
  ".........ffffffoo.............",
  "........fffffooooo............",
  "........fffffooogEonn.........",
  "........ffffffooooGnnnn.......",
  "........fFfffffoooqbbnn.......",
  "..XX.....Ffffff...BB.bn.......",
  ".XXXX.....FFfff......Bb.......",
  "XcXXX..wwwwwwww...............",
  "XcXcX.wwwwwwwwww..............",
  "XcXcO.uuueeeeuuu..............",
  "XcXcXuuuuuuuuueuaa............",
  "XcXcXuueuuuuuueuaa............",
  "XcXcXuueeeeuuueuaa............",
  "XGXcXuuuuueuuueuaa............",
  "XcXcXuuuueeuuueuaa............",
  "XcXcXuuuuuuuuueuaa............",
  "XcXcXuuuuuuuuJeuaa............",
  "XcXGXxxxxOxxxJxxaa............",
  "XcXcXuuuuuuuuueuhh............",
  "XcXcXuuuuuuuuueu..............",
  "XcXcGuuuuuuuuueu..............",
  "XcXG.uuuujj.uuuu..............",
  "XcG..eeeejj.eeee..............",
  "XG......jjj..jjj..............",
  "G.......jjj..jjj..............",
  "........OOO..OOO..............",
  "........jG....Gj..............",
  "........jjj..jjj..............",
  "........jjj..jjj..............",
  "........jjj..jjj..............",
  "........TT....TT..............",
  ".......TTTT..TTTT.............",
  "......TTTTTT.TTTTTT...........",
  ".....TT.TT.T.TT.TT.T..........",
  ".....C..C..CC..C..CC.........."
 ],
 "FACE": [
  ".........ffffoo...............",
  "........fffooooo..............",
  "........fEffogGo..............",
  "........ffFnnnoo..............",
  ".........fFqnnbq..............",
  "..........FBnbB...............",
  "...........BbB................"
 ]
};

  const NAME = "Silicon Wing";
  WARRIORS.push({
    name: NAME, species: "Cinereous vulture", waist: 15, era: 5,
    regions: {
      f: "cinH", F: { ramp: "cinH", tone: 0 }, o: { ramp: "chrome", tone: 0 }, g: flat(GRN), E: flat("#0a1a0e"), G: flat(GRN),
      n: flat("#e4ecf6"), b: flat("#b0bacb"), B: flat("#7a8496"), q: flat("#2a2d37"),
      w: "wing", u: "violetC", e: flat(GRN), x: "black", O: "chrome", X: "chrome", c: "carbon",
      j: "techP", T: "legsG", C: flat("#e4dccb"), a: "violetC", h: "cinH", J: "chrome", k: flat(GRN),
    },
    lamp: { x: 20, y: 21, r: 4, c: GRN },
    marks: [],
    glints: [[15, 2, "o"], [2, 7, "X"]],
    rows: G(GR.FRONT),
    views: { bare: G(GR.BARE), front: G([...GR.BARE.slice(0, 1), ...GR.FACE, ...GR.BARE.slice(8)]) },
  });
  ANIM[NAME] = {
    head: { chars: "fFogEGnbBq", rows: [0, 7], cols: [8, 24] }, eyes: { chars: "E", to: "f" }, glow: { g: GRN2, G: GRN2, k: GRN2 }, top: [12, -7],
    gear: { chars: "ahJk", rows: [11, 24], cols: [16, 22] },
    work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
  };
  WEAPONS[NAME] = { name: "data spike", chars: "Jk", cols: [19, 22], pivot: [20, 17], angle: 0 };


  // ── His clips. Who he is, in every clip: a quiet operator who lives inside his machines. His mood shows
  // in the green light (the cyber-eye, the seams of his coat, the tips of the machine wing): green at
  // work, white when it lands, red on alert, amber when he is stopped, dark when he sleeps. The data
  // spike is in his fist when he fights (action, idle, threat, done, stumble, fly); every other clip has
  // it sheathed at his hip ("bare") and his hands busy with a device: a phone, a notebook, a tablet, a PC
  // on a stand, a smartwatch, a headset. The clips that speak to you turn him three-quarters to you
  // ("front"). His crew run a desk rig beside him: Byte, a little bot who types; Ping, a drone who
  // scans; Root, a server rack who blinks along.
  const { CY, MAG, WHITE, INK, AMBER, SPARK, P, bang, battery, ask } = TK;
  const SCR = "#0a1a0e", CASE = "#5a6274", BEZ = "#7a8496", LIT = "#b0bacb", BSOD = "#2a5aff", COP = "#3a6aff", SOLAR = "#3a5ab8";
  const check = (x, y, c = GRN) => TK.check(x, y, c);

  // His arms: a violet coat sleeve and a dark glove; `up` shows the palm. The near arm drops the one
  // that hangs at his side; the far one comes from behind the coat.
  const arm = (sx, sy, drop) => (x, y, up) => ({ drop, draw: [["sleeve", sx, sy, x, y, "violetC", null, 1], ["glove", x, y, "cinH", up]] });
  const RH = arm(16, 11, [{ chars: "ah", rows: [11, 19], cols: [16, 17] }]);
  const LH = arm(8, 11, []);
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const RESTL = [9, 18], RESTR = [16, 19];
  const FOLD = { lh: [14, 15], rh: [10, 15] };
  const TAP = { rows: [24, 35], cols: [12, 19], dy: -1 };
  // His light: eye, coat seams and wing tips together.
  const MOOD = (c) => ({ recolor: { g: c, G: c, e: c } });
  // dev: a device drawn over the hands (a notebook, a tablet held from below); under: one the hand closes over.
  const F = ({ view, lh, rh, dev, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, dev ? { vfx: dev } : {}, rest);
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

  // ── His devices, drawn as little pictures. "." is a screen's dark.
  const PAL = { c: CASE, b: BEZ, l: LIT, s: SCR, g: GRN, w: GRN2, d: GRND, r: RED, a: AMBER, W: WHITE, B: BSOD, k: INK, y: CY, m: MAG };
  const pic = (x, y, rows, extra = {}) => pix(x, y, rows, { ...PAL, ...extra });
  const dark = (l) => l.replace(/\./g, "s");
  // Glyphs for a 3 x 5 phone screen.
  const GLY = {
    bang: [".r.", ".r.", ".r.", "...", ".r."],
    bangW: [".W.", ".W.", ".W.", "...", ".W."],
    ask: ["gg.", "..g", ".g.", "...", ".g."],
    ok: ["...", "..g", "g.g", ".g.", "..."],
    lock: ["...", ".r.", "rrr", ".r.", "..."],
    x: ["...", "r.r", ".r.", "r.r", "..."],
    pause: ["...", "a.a", "a.a", "a.a", "..."],
    note: [".gg", ".g.", ".g.", "gg.", "gg."],
    dead: ["...", "...", "...", "...", "..."],
  };
  const CODE = ["gg.www.", ".gggg..", "ww.gg.g", "g..www.", ".ggg.gg", "www..g.", "gg.gggg", ".w.ww.."];
  const code = (k, n = 4, w = 7) => Array.from({ length: n }, (_, i) => CODE[(k + i) % CODE.length].slice(0, w));
  const load = (n) => ["...", "...", ["...", "g..", "gg.", "ggg"][Math.min(3, n)], "...", "..."];
  const radar = (k) => [["...", ".g.", "..."], ["g..", ".g.", "..."], [".g.", ".g.", "..."], ["..g", ".g.", "..."]][k % 4].concat(["...", "..."]);
  const call = (k) => [["...", "..g", ".gg", "ggg", "..."], ["...", "...", "g.g", "ggg", "..."], ["...", ".g.", "ggg", "ggg", "..."]][k % 3];
  // A phone, 5 x 7.
  const phone = (x, y, g) => pic(x, y, ["ccccc", ...g.map((r) => "c" + dark(r) + "c"), "ccbcc"]);
  // A notebook opened to you, 11 x 8: the lid with a 7 x 4 screen, then the keyboard.
  const laptop = (x, y, lines) => pic(x, y, [".ccccccccc.", ...lines.map((l) => ".c" + dark(l) + "c."), ".ccccccccc.", "lllllllllll", ".bbbbbbbbb."]);
  // The notebook shut, lying flat, its sleep light on or off.
  const shut = (x, y, on) => pic(x, y, ["lllllllllll", "cccccccc" + (on ? "g" : "d") + "cc"]);
  // A tablet, 7 x 9, a 5 x 7 screen.
  const tablet = (x, y, lines) => pic(x, y, ["ccccccc", ...lines.map((l) => "c" + dark(l) + "c"), "cccbccc"]);
  // A PC monitor, 11 x 9 with its stand; a 9 x 5 screen.
  const monitor = (x, y, lines) => pic(x, y, ["ccccccccccc", ...lines.map((l) => "c" + dark(l) + "c"), "ccccccccccc", "....bbb....", "..lllllll.."]);
  // A tower, 5 x 10, its lights blinking with f.
  const tower = (x, y, f) => pic(x, y, ["ccccc", "cbbbc", "ccccc", "c" + (f % 2 ? "g" : "d") + "c" + (f % 3 ? "a" : "c") + "c", "ccccc", "cbcbc", "ccccc", "cbcbc", "ccccc", "lc.cl"]);
  // A data chip, and a smartwatch face counting down (n of 4 quarters left).
  const chip = (x, y) => pic(x, y, ["lll", "gwg"]);
  const watch = (x, y, n) => pic(x, y, [".ccc.", "c" + (n > 3 ? "g" : "s") + (n > 0 ? "g" : "s") + (n > 2 ? "g" : "s") + "c", "c" + (n > 1 ? "g" : "s") + "w" + (n > 1 ? "g" : "s") + "c", "c" + dark("...") + "c", ".ccc."], { g: n > 1 ? GRN : RED });
  // His eye's display: a box of light in front of the beak, the beam from the eye.
  const hud = (x, y, lines, c = GRND) => [["trail", 19, 3, x, y + 2, c], ...pic(x, y, ["ddddddd", ...lines.map((l) => "d" + l + "d"), "ddddddd"], { d: c })];
  // Green data, a run of px along a line.
  const gbits = (x0, y0, x1, y1, k = 0) => {
    const out = [[], []], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
    for (let i = 0; i <= n; i += 2) out[(i / 2 + k) % 2].push(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n));
    return [["dots", GRN, ...out[0]], ["dots", GRN2, ...out[1]]];
  };
  // Lights running down the machine wing's blade tips.
  const WING = [[1, 14], [3, 18], [4, 21], [3, 22], [2, 23], [1, 24], [0, 25]];
  const run = (i, c = "#ffffff") => ["dots", c, ...WING[i % WING.length]];
  const SCREEN = (x, y, r = 6) => ({ lamp: { x, y, r, c: GRN } });

  // ── Attack, "injection": his eye locks the target in its display, the wing's blades flare,
  // he throws the spike across the tile into a hostile PC, green code spreads through it, the screen
  // turns green and shatters, and the spike flickers back into his fist.
  const SKULL = ["..rrrrr..", ".rr.r.rr.", ".rrrrrrr.", "..r.r.r..", "........."];
  const HACKED = ["..ggggg..", ".gg.g.gg.", ".ggggggg.", "..g.g.g..", "........."];
  const MIXED = ["..rgrrg..", ".rg.r.gr.", ".grrgrrg.", "..r.g.r..", "...g....."];
  const pc = (lines) => monitor(46, 8, lines);
  const virus = (n) => ["dots", GRN, ...[[48, 8], [55, 9], [46, 12], [56, 13], [50, 7], [53, 15], [45, 10], [57, 11]].slice(0, n).flat()];
  const spike = (x, y) => pix(x - 4, y, ["JJkkkk"], { J: "#b0bacb", k: GRN });
  const GONE = { side: "bare", hide: "J" };
  ACTIONS[NAME] = [
    { vfx: [...hud(24, -2, [".....", "..r..", ".rrr.", "..r.."], RED), ...pc(SKULL)], recolor: { g: RED, G: RED }, ms: 200 },
    { vfx: [...hud(24, -2, [".....", ".r.r.", "..r..", ".r.r."], RED), ...pc(SKULL), ["trail", 31, 1, 46, 10, RED], ["ring", 51, 11, 3, 3, RED, true]], recolor: { g: RED, G: RED }, ms: 220 },
    { gear: [0, -1], ...MOOD(GRN2), recolor: { g: GRN2, G: GRN2, e: GRN2, X: "#ffffff", k: GRN2 }, vfx: [...pc(SKULL)], ms: 140 },
    { gear: [-1, -2], ...MOOD(GRN2), vfx: [["dots", GRN, 0, 6, 1, 5, 2, 4], ...pc(SKULL)], ms: 100 },
    { ...GONE, vfx: [...spike(32, 11), ["trail", 22, 14, 27, 11, GRND], ...pc(SKULL)], ms: 60 },
    { ...GONE, vfx: [...spike(42, 11), ["trail", 30, 11, 37, 11, GRND], ...pc(SKULL)], ms: 60 },
    { ...GONE, vfx: [...pc(SKULL), ...spike(51, 11), ["burst", 51, 11, 3, GRN]], lamp: { x: 51, y: 11, r: 6, c: GRN }, ms: 110 },
    { ...GONE, vfx: [...pc(MIXED), ...spike(51, 11), virus(3)], ms: 100 },
    { ...GONE, vfx: [...pc(MIXED), ...spike(51, 11), virus(6)], ms: 100 },
    { ...GONE, vfx: [...pc(HACKED), ...spike(51, 11), virus(8)], lamp: { x: 51, y: 11, r: 8, c: GRN }, ms: 160 },
    { ...GONE, vfx: [["burst", 51, 11, 5, GRN], ["dots", GRND, 45, 6, 57, 5, 44, 16, 58, 17, 51, 19], ...pic(48, 15, ["....bbb...."]), ...pic(46, 16, ["..lllllll.."])], ms: 110 },
    { ...GONE, vfx: [["dots", GRND, 46, 20, 56, 21, 51, 22], ["dots", GRN, 20, 17, 21, 20, 19, 22]], ms: 90 },
    { gear: [0, 0], recolor: { k: "#ffffff" }, vfx: [["dots", GRN2, 18, 18, 22, 19, 21, 23]], ms: 80 },
    { recolor: { k: GRN2 }, ms: 120 },
    { head: [0, -1], ms: 160 },
    { blink: 1, ms: 140 },
    { ms: 420 },
  ];

  // Idle: a light runs down the machine wing; then his eye throws up its display and code scrolls by;
  // he turns the spike in his fist.
  IDLE[NAME] = idleOf([
    { vfx: [run(0)], ms: 110 }, { vfx: [run(1)], ms: 110 }, { vfx: [run(2)], ms: 110 }, { vfx: [run(3)], ms: 110 },
    { vfx: [run(4)], ms: 110 }, { vfx: [run(5)], ms: 110 }, { vfx: [run(6)], ms: 110 },
    { recolor: { g: GRN2, G: GRN2 }, vfx: hud(24, -2, ["     ", "     ", "     "].map(() => ".....")), ms: 90 },
    ...[0, 1, 2, 3].map((k) => ({ vfx: hud(24, -2, code(k, 3, 5)), ms: 150 })),
    { gear: [0, -1], recolor: { k: GRN2 }, ms: 140 },
    { ms: 200 },
    { blink: 1, ms: 130 },
    { ms: 300 },
  ]);

  // Run: the spike sheathed, his phone held out in front, the map on it.
  RUN[NAME] = { back: { rows: [24, 35], cols: [5, 11] }, front: { rows: [24, 35], cols: [12, 19] }, top: 24, dust: [8, 16],
    extra: { side: "bare", ...RH(24, 14), under: phone(23, 8, ["g..", "ggg", "..g", ".gg", ".r."]) } };

  // Done: a tablet in his hand, the upload bar filling; a green check over him, the wing lit, a nod.
  const upload = (n) => [".....", "..g..", ".ggg.", "..g..", ".....", "g".repeat(n).padEnd(5, "."), "....."];
  DONE[NAME] = [
    F({ view: BARE, rh: [22, 17], under: tablet(21, 9, upload(1)), ...SCREEN(24, 13), ms: 160 }),
    F({ view: BARE, rh: [22, 17], under: tablet(21, 9, upload(3)), ...SCREEN(24, 13), ms: 160 }),
    F({ view: BARE, rh: [22, 17], under: tablet(21, 9, upload(5)), ...MOOD(GRN2), vfx: [["dots", GRN2, 20, 8, 28, 8, 20, 18, 28, 18]], ms: 140 }),
    F({ view: BARE, rh: [22, 17], under: tablet(21, 9, ["....."].concat(GLY.ok.map((r) => "." + r + "."), ["....."])), ...MOOD(GRN2), vfx: [check(13, -1), ["dots", GRN2, 10, -4, 20, -5]],
      lamp: { x: 14, y: -3, r: 8, c: GRN }, ms: 280 }),
    F({ view: BARE, rh: [22, 17], under: tablet(21, 9, ["....."].concat(GLY.ok.map((r) => "." + r + "."), ["....."])), head: [0, 1], vfx: [check(13, -1, GRN2)], ms: 220 }),
    F({ view: BARE, blink: 1, ms: 160 }),
    F({ view: BARE, ...MOOD(GRN2), ms: 300 }),
  ];

  // Sleep: arms folded, chin down, every light gone dark; the shut notebook at his feet breathes its
  // sleep light.
  const DIM = { recolor: { g: GRND, G: GRND, e: "#1c4a24" } };
  SLEEP[NAME] = [
    F({ view: BARE, ...FOLD, head: [0, 2], ...DIM, vfx: shut(20, 33, 0), fx: [["zs", 21, -2, GRND]], ms: 1400 }),
    F({ view: BARE, ...FOLD, head: [0, 2], ...DIM, vfx: shut(20, 33, 1), fx: [["zs", 21, -2, GRND], ["z", 24, -7, GRN]], ms: 1400 }),
    F({ view: BARE, ...FOLD, head: [0, 2], band: 1, ...DIM, vfx: shut(20, 33, 0), ms: 700 }),
  ];

  // Approval: turned to you, his phone held up with a "!" on it, bouncing; the lights flash red.
  APPROVAL[NAME] = [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [21, 12], under: phone(19, 5, k % 2 ? GLY.bangW : GLY.bang), ...MOOD(k % 2 ? WHITE : RED), dy: k % 2 ? -1 : 0,
    vfx: [bang(22, -8, k % 2 ? WHITE : RED)], ...(k % 2 ? {} : { lamp: { x: 21, y: 8, r: 6, c: RED } }), ms: 200 }));

  // Search: his phone held out, its radar sweeping, rings going out from it until something pings back.
  SEARCH[NAME] = [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [24, 13], head: [1, 0], under: phone(23, 6, radar(k)), vfx: [["ring", 25, 9, 3 + k * 3, 2 + k * 2, k % 2 ? GRND : GRN, false]], ms: 200 }))
    .concat([F({ view: BARE, rh: [24, 13], head: [1, 1], under: phone(23, 6, GLY.ok), ...MOOD(GRN2), vfx: [["ring", 31, 22, 2, 1, GRN, false], ["trail", 27, 10, 31, 21, GRN]], fx: [["bang", 18, -6, GRN]], ms: 380 })]);

  // Fail: his notebook crashes: red code, then a blue screen, sparks out of the keyboard, smoke; his
  // lights go red and his head drops.
  const BLUE = ["BWBBBBB", "BBBWWWB", "BWBBBBB", "BBBWWBB"];
  const RIGS = { rh: [20, 19] };
  FAIL[NAME] = [
    F({ view: BARE, ...RIGS, dev: laptop(18, 11, code(2).map((l) => l.replace(/[gw]/g, "r"))), lamp: { x: 23, y: 14, r: 6, c: RED }, ...MOOD(RED), ms: 160 }),
    F({ view: BARE, ...RIGS, dev: laptop(18, 11, BLUE), lamp: { x: 23, y: 14, r: 9, c: BSOD }, ...MOOD(RED), ms: 220 }),
    F({ view: BARE, ...RIGS, dev: laptop(18, 11, BLUE), vfx: [["burst", 23, 18, 3, AMBER]], fx: [["bang", 12, -6, AMBER]], ...MOOD(RED), ms: 120 }),
    F({ view: BARE, ...RIGS, dev: laptop(18, 11, BLUE), head: [0, 1], vfx: [["puff", 22, 9, 2], ["dots", SPARK, 20, 16, 26, 17]], ...MOOD(RED), ms: 400 }),
    F({ view: BARE, ...RIGS, dev: laptop(18, 11, BLUE), head: [0, 1], band: 1, vfx: [["puff", 24, 6, 1]], ...DIM, ms: 600 }),
    F({ view: BARE, ...RIGS, dev: laptop(18, 11, BLUE), head: [0, 1], blink: 1, ...DIM, ms: 500 }),
  ];

  // Hello, turned to you: he raises a hand, the machine wing lifts its blades over his shoulder and
  // they light green.
  const lift = (k) => pix(0, 6 - k, ["..XG", ".XcX", "XcX.", "cX..", "X..."].slice(0, k + 1), { X: "#b0bacb", c: "#22252e", G: GRN });
  HELLO[NAME] = [
    { side: "front", ms: 200 },
    F({ view: FRONT, rh: [19, 6], vfx: lift(1), ms: 150 }),
    F({ view: FRONT, rh: [20, 3], vfx: lift(3), ms: 160 }),
    F({ view: FRONT, rh: [21, 2], vfx: lift(4), ...MOOD(GRN2), ms: 240 }),
    F({ view: FRONT, rh: [20, 3], vfx: lift(3), ms: 160 }),
    F({ view: FRONT, rh: [19, 7], vfx: lift(1), ms: 150 }),
    { side: "front", blink: 1, ms: 140 },
    { side: "front", ms: 500 },
  ];

  // His desk rig, beside him: a desk, a PC on it, a tower under it. Byte is a little bot who types at
  // the keyboard; Ping a drone who hovers and scans; Root a server rack who blinks along.
  const desk = [...pic(33, 25, ["llllllllllllllllllll"]), ...pic(34, 26, ["b................b"]), ...pic(34, 27, ["b................b"]),
    ...pic(34, 28, ["b................b"]), ...pic(34, 29, ["b................b"]), ...pic(34, 30, ["b................b"]),
    ...pic(34, 31, ["b................b"]), ...pic(34, 32, ["b................b"]), ...pic(34, 33, ["b................b"]), ...pic(34, 34, ["b................b"]), ...pic(34, 35, ["b................b"])];
  const kbd = pic(46, 24, ["llllll"]);
  const byte = (x, y, f) => pic(x, y, [".lll.", "lwgwl", ".lll.", (f % 2 ? "l.ccc" : "ccc.l"), ".c.c."]);
  const ping = (x, y, f) => [...pic(x, y, [f % 2 ? "ll.ll" : ".l.l.", "lcccl", "..g.."]), ...(f % 2 ? [] : gbits(x + 2, y + 3, x + 2, 15, f))];
  const root = (x, y, f) => pic(x, y, ["ccccc", ...Array.from({ length: 5 }, (_, i) => "c" + ((f + i) % 3 ? "g" : "d") + "b" + ((f + i) % 2 ? "a" : "d") + "c"), "ccccc", "cbbbc", "cbbbc", "ccccc", "l...l"]);
  const rig = (n, f) => {
    const screen = n >= 1 ? code(f, 5, 9).map((l) => l.padEnd(9, ".")) : ["........."].concat(code(0, 4, 9).map(() => "........."));
    const out = [...desk, ...monitor(36, 16, screen), ...tower(36, 26, f), ...kbd];
    if (n >= 1) out.push(...byte(47, 19, f));
    if (n >= 2) out.push(...ping([38, 41, 44, 47, 44, 41][f % 6], 6 + (f % 2), f));
    if (n === 3) out.push(...root(55, 23, f));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => F({ view: BARE, ...FOLD,
    head: [1, 0], blink: f === 5 ? 1 : 0, ...MOOD(f % 2 ? GRN2 : GRN), vfx: rig(n, f), lamp: { x: 41, y: 18, r: 8, c: GRN },
    fx: n === 3 && f === 2 ? [["note", 56, 18, GRN]] : [], ms: 240 })) });

  // A PC on a floor stand beside him, for planning.
  const kiosk = (lines) => [...monitor(21, 9, lines), ...pic(26, 18, ["l", "l", "l", "l", "l", "l", "l", "l", "l", "l", "l", "l", "l", "l", "l", "l"]), ...pic(23, 34, ["lllllll"])];
  const PLAN = [
    ["ww.......", "ww.......", ".........", ".........", "........."],
    ["ww.d.ww..", "ww...ww..", ".........", ".........", "........."],
    ["ww.d.ww..", "ww...ww..", "......d..", ".....ww..", ".....ww.."],
    ["ww.d.ww..", "ww...ww..", "d.....d..", "aa...ww..", "aa...ww.."],
  ];

  UNIQUE[NAME] = {
    // Thinking: his phone in hand, the loading bar crawling and dots rising over him, until it lights up with an idea.
    think: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [24, 13], head: [1, 0],
      under: phone(23, 6, k === 3 ? [".g.", ".g.", ".g.", "...", ".g."] : load(k + 1)), ...(k === 3 ? MOOD(GRN2) : {}),
      fx: k < 3 ? [0, 1, 2].slice(0, k).map((i) => ["dot", 16 + i * 2, -3 - i]) : [["bang", 18, -6, GRN]], ms: k === 3 ? 420 : 320 })) },
    // Reading: a tablet in his hand, head down, the page scrolling.
    read: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [22, 17], head: [0, 1], under: tablet(21, 9, code(k, 7, 5)), ...SCREEN(24, 13, 5), blink: k === 3 ? 1 : 0, ms: k === 3 ? 160 : 320 })) },
    // Asking: palms up, his phone on one with a "?" on it, and a "?" in green over him.
    question: { loop: true, frames: [
      F({ view: BARE, head: [1, 0], ms: 200 }),
      F({ view: BARE, lh: [4, 15, 1], rh: [23, 15, 1], head: [1, -1], under: phone(21, 7, GLY.ask), vfx: [ask(20, -7, GRN)], ms: 300 }),
      F({ view: BARE, lh: [4, 14, 1], rh: [23, 14, 1], head: [1, -1], under: phone(21, 6, GLY.ask), vfx: [ask(20, -7, GRN2)], ms: 300 }),
      F({ view: BARE, head: [1, -1], blink: 1, vfx: [ask(20, -7, GRN)], ms: 200 }),
    ] },
    // Listening: turned to you, a hand at the headset on his ear, the earpiece lit, waves coming in.
    listen: { loop: true, frames: [0, 1, 2].map((k) => F({ view: FRONT, rh: [18, 5], vfx: [...pic(15, 2, ["ll", "lg", "ll"]), ...pic(13, 5, ["ld"]),
      ["arc", 18, 3, 3 + (k % 2), -50, 50, k === 2 ? GRND : GRN, 1]], ...(k === 1 ? MOOD(GRN2) : {}), head: [0, k === 2 ? 1 : 0], ms: k === 2 ? 300 : 220 })) },
    // Speaking: turned to you, on a call, the phone at his beak, the sound bars jumping.
    speak: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: FRONT, rh: [20, 10], under: phone(19, 2, call(k)),
      fx: k % 2 ? [] : [["talk", 21, -6, GRN2]], ms: k % 2 ? 110 : 140 })) },
    // Dancing: his phone held up as a light, the music on it; the wing cycles colours on the beat.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [[21, 4], [22, 3], [21, 4], [20, 5]][k], under: phone(19 + (k % 2), -4 + (k === 3 ? 1 : 0), GLY.note),
      ...MOOD([GRN, CY, MAG, AMBER][k]), recolor: { g: [GRN, CY, MAG, AMBER][k], G: [GRN, CY, MAG, AMBER][k], e: [GRN, CY, MAG, AMBER][k], X: k % 2 ? "#ffffff" : LIT },
      head: [0, k % 2], dx: [0, 1, 0, -1][k], vfx: [run(k * 2, [GRN, CY, MAG, AMBER][k])], fx: k === 1 ? [["note", 4, -4, CY]] : [], ms: 190 })) },
    // Swallowing (a dropped file): a glowing data chip, down in one; the seams of his coat light up.
    swallow: keys(false, [
      { view: BARE, rh: [21, 15], vfx: chip(20, 12), ms: 240 },
      { view: BARE, rh: [21, 8], head: [0, -1], in: 1, vfx: chip(20, 5), ms: 400 },
      { view: BARE, rh: [20, 12], vfx: [["dots", GRN, 17, 8, 16, 10]], ms: 200 },
      { view: BARE, blink: 1, in: 1, recolor: { e: GRN2 }, vfx: [["dots", GRN2, 14, 12, 14, 15]], ms: 200 }, { view: BARE, ...MOOD(GRN2), ms: 300 },
    ]),
    // Preening: he wipes the lens of his cyber-eye, and it recalibrates, a crosshair turning in his display.
    preen: keys(false, [
      { view: BARE, rh: [18, 3], ms: 180 },
      { view: BARE, rh: [20, 2], ms: 180 },
      { view: BARE, rh: [18, 3], ms: 180 },
      { view: BARE, in: 1, ...MOOD(GRN2), vfx: hud(24, -2, [".....", "..d..", ".ddd.", "..d.."], GRN), ms: 220 },
      { view: BARE, vfx: hud(24, -2, [".....", ".d.d.", "..d..", ".d.d."], GRN), ms: 160 },
      { view: BARE, blink: 1, ms: 300 },
    ]),
    // Startled: his phone buzzes in his coat; he jumps, pulls it out and reads the alert.
    startle: { loop: false, frames: [
      F({ view: BARE, vfx: [["dots", GRN, 12, 19, 15, 18, 12, 21, 15, 22]], ms: 120 }),
      F({ view: BARE, lh: [4, 9, 1], rh: [22, 9, 1], dy: -2, ...MOOD(WHITE), fx: [["bang", 14, -8, SPARK]], ms: 110 }),
      F({ view: BARE, lh: [4, 9, 1], rh: [22, 9, 1], dy: -1, ms: 120 }),
      F({ view: BARE, rh: [24, 13], head: [1, 1], under: phone(23, 6, GLY.bang), ...MOOD(RED), ms: 300 }),
      F({ view: BARE, rh: [24, 13], head: [1, 1], blink: 1, under: phone(23, 6, GLY.ok), ms: 200 }), F({ view: BARE, ms: 300 }),
    ] },
    // Basking: solar charging; eyes shut, the wing's blades turned to the sun as panels, a battery filling.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, ...FOLD, head: [-1, -1], blink: 1, recolor: { X: SOLAR, g: GRN, G: GRN, e: GRN },
      lamp: { x: 30, y: -6, r: 12, c: "#ffe08a" }, vfx: [...battery(20, -8, k), ...(k === 3 ? [["dots", "#ffe08a", 2, 8, 1, 12, 3, 16]] : [])], ms: 420 })) },
    // Threatening: the spike up, his lights red, his display locking a red crosshair on you.
    threat: { loop: true, frames: [0, 1, 2].map((k) => ({ gear: [0, -1], ...MOOD(RED), recolor: { g: RED, G: RED, e: RED, k: k % 2 ? "#ffffff" : GRN2 },
      vfx: hud(24, -2, k === 1 ? [".....", "..r..", ".rrr.", "..r.."] : [".....", ".r.r.", ".....", ".r.r."], RED),
      fx: k === 1 ? [["vein", 12, -7, RED]] : [], lamp: { x: 20, y: 18, r: 6, c: RED }, ms: 200 })) },
    // Gaping: a yawn, the beak wide, a low battery flashing over him.
    gape: { loop: true, frames: [
      F({ view: BARE, head: [0, -1], blink: 1, vfx: battery(20, -8, 1), ms: 300 }),
      F({ view: BARE, head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [18, 24], dy: 1 }], vfx: [["dots", INK, 19, 6, 20, 6], ...battery(20, -8, 1)], ms: 600 }),
      F({ view: BARE, blink: 1, ms: 300 }),
      F({ view: BARE, ms: 400 }),
    ] },
    // Taking off: thrusters in his boots, the wing lit, the spike in his fist.
    fly: { loop: true, frames: TK.rise([8, 15]).map((f, k) => P(MOOD(k % 2 ? GRN2 : GRN), f)) },
    // Editing: the notebook on his arm, typing, the code scrolling, a cursor blinking.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [[21, 19], [23, 19], [20, 19], [24, 19]][k], head: [0, 1],
      dev: [...laptop(18, 11, code(k).map((l, i) => (i === 3 ? l.slice(0, 4) + (k % 2 ? "w" : ".") + ".." : l))), ["dots", GRN2, [21, 23, 20, 24][k], 17]], ...SCREEN(23, 14), ms: 200 })) },
    // Planning: a PC on a stand beside him, the plan drawn on it box by box as he points.
    plan: { loop: true, frames: [0, 1, 2, 3, 3].map((n, k) => F({ view: BARE, rh: [20, 13], head: [1, 0], blink: k === 4 ? 1 : 0,
      vfx: kiosk(PLAN[n]), ...SCREEN(26, 12), ms: k === 3 ? 420 : 300 })) },
    // A helper sent: he taps his phone, a beam goes to the desk, Byte is put together out of light and
    // starts typing; the PC lights green. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [24, 13], head: [1, 1], under: phone(23, 6, GLY.dead), vfx: [...desk, ...monitor(36, 16, ["........."].concat(["........."], ["........."], ["........."], ["........."])), ...tower(36, 26, 0), ...kbd], ms: 240 }),
      F({ view: BARE, rh: [24, 13], head: [1, 1], under: phone(23, 6, code(1, 5, 3)), vfx: [...desk, ...monitor(36, 16, Array(5).fill(".........")), ...tower(36, 26, 1), ...kbd, ...gbits(28, 9, 49, 20)], ms: 160 }),
      F({ view: BARE, rh: [24, 13], head: [1, 0], vfx: [...desk, ...monitor(36, 16, Array(5).fill(".........")), ...tower(36, 26, 2), ...kbd, ...pic(47, 22, ["ccc.l", ".c.c."]), ["dots", GRN2, 48, 20, 50, 19]], ms: 140 }),
      F({ view: BARE, head: [1, 0], vfx: [...desk, ...monitor(36, 16, Array(5).fill(".........")), ...tower(36, 26, 3), ...kbd, ...pic(47, 20, ["lwgwl", ".lll.", "ccc.l", ".c.c."])], ms: 140 }),
      F({ view: BARE, head: [1, 0], vfx: [...desk, ...monitor(36, 16, Array(5).fill(".........")), ...tower(36, 26, 4), ...kbd, ...byte(47, 19, 0)], ms: 200 }),
      F({ view: BARE, head: [1, 0], blink: 1, ...MOOD(GRN2), vfx: rig(1, 1), lamp: { x: 41, y: 18, r: 8, c: GRN }, ms: 420 }),
    ] },
    // The web: the notebook in both hands, the wifi coming in over it in arcs and the data pouring down.
    web: { loop: true, frames: [0, 1, 2, 3, 4].map((k) => F({ view: BARE, ...RIGS,
      dev: laptop(18, 11, k > 2 ? code(k) : [".......", "...g...", "..g.g..", "......."]), ...SCREEN(23, 14),
      vfx: [["arc", 25, 10, 2, -135, -45, GRN, 1], ...(k > 0 ? [["arc", 25, 10, 3, -135, -45, k % 2 ? GRN2 : GRN, 1]] : []), ...(k > 1 ? [["arc", 25, 10, 4, -135, -45, GRND, 1]] : []),
        ...(k > 2 ? gbits(27, -6, 27, 5, k) : [])], ms: k === 4 ? 260 : 160 })) },
    // Context nearly full: turned to you, a whole server rack held over his head, sinking a step at a time.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => F({ view: FRONT, lh: [6, -1 + n, 1], rh: [19, -1 + n, 1], head: [0, n >= 2 ? 1 : 0], band: n >= 2 ? 1 : 0,
      vfx: [...pic(5, -6 + n, ["ccccccccccccccc", "cgbbbbbabbbbbgc", "ccccccccccccccc", "cdbbbbbgbbbbbdc", "ccccccccccccccc"]), ...battery(23, -6, n >= 2 ? 1 : 2)],
      ms: n === 3 ? 600 : 400 })) },
    // A tool failed and the job goes on: his phone throws a red X and sparks; he shakes it, it reboots, on he goes.
    stumble: { loop: false, frames: [
      F({ view: BARE, rh: [24, 13], under: phone(23, 6, code(3, 5, 3)), ms: 160 }),
      F({ view: BARE, rh: [24, 13], under: phone(23, 6, GLY.x), vfx: [["dots", SPARK, 28, 5, 29, 7, 22, 4]], fx: [["bang", 12, -6, AMBER]], ...MOOD(RED), ms: 140 }),
      F({ view: BARE, rh: [25, 12], under: phone(24, 5, GLY.x), dx: -1, ms: 90 }),
      F({ view: BARE, rh: [23, 13], under: phone(22, 6, GLY.x), dx: 1, ms: 90 }),
      F({ view: BARE, rh: [24, 13], under: phone(23, 6, load(2)), ms: 200 }),
      F({ view: BARE, rh: [24, 13], under: phone(23, 6, GLY.ok), ...MOOD(GRN2), ms: 220 }),
      F({ view: BARE, ms: 400 }),
    ] },
    // Before he sleeps: a stretch, the beak open, the notebook snapped shut on his arm, the lights dimming.
    yawn: keys(false, [
      { view: BARE, rh: [20, 19], dev: laptop(18, 11, code(0)), ms: 200 },
      { view: BARE, rh: [20, 19], dev: shut(18, 17, 1), ms: 160 },
      { view: BARE, lh: [3, 2], rh: [21, 2], head: [0, -1], in: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [18, 24], dy: 1 }], vfx: [["dots", INK, 19, 6, 20, 6]], ms: 600 },
      { view: BARE, ...FOLD, in: 1, ...DIM, ms: 300 },
      { view: BARE, ...FOLD, head: [0, 2], ...DIM, vfx: shut(20, 33, 1), ms: 900 },
    ]),
    // The user stopped him: turned to you, a raised palm, his lights amber, a pause sign in the air.
    stopped: keys(false, [
      { view: FRONT, ms: 100 },
      { view: FRONT, rh: [21, 8, 1], ...MOOD(AMBER), in: 1, vfx: pic(19, -6, ["aa.aa", "aa.aa", "aa.aa", "aa.aa"]), ms: 400 },
      { view: FRONT, rh: [21, 8, 1], ...MOOD(AMBER), head: [0, 1], vfx: pic(19, -6, ["aa.aa", "aa.aa", "aa.aa", "aa.aa"]), ms: 220 },
      { view: FRONT, rh: [21, 8, 1], ...MOOD(AMBER), vfx: pic(19, -6, ["aa.aa", "aa.aa", "aa.aa", "aa.aa"]), ms: 400 },
      { view: FRONT, in: 1, ms: 700 },
    ]),
    // Out of turns until the plan resets: arms folded, a loading ring turning over him, a boot tapping.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, ...FOLD, head: [1, 1], legs: k % 2 ? [TAP] : [],
      vfx: [...(() => { const R = [[26, -3], [28, -2], [29, 0], [28, 2], [26, 3], [24, 2], [23, 0], [24, -2]]; return [["dots", GRND, ...R.flat()], ["dots", GRN2, ...R[(k * 2) % 8], ...R[(k * 2 + 1) % 8]]]; })()],
      blink: k === 5 ? 1 : 0, ms: 320 })) },
    // The checks passed: turned to you, both fists up, the phone held high with a check on it, green
    // code bursting like fireworks.
    celebrate: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [4, 3], rh: [20, 3], ...MOOD(GRN2), in: 1, under: phone(19, -4, GLY.ok), vfx: [check(12, -2)], ms: 200 },
      { view: FRONT, lh: [4, 2], rh: [20, 2], ...MOOD(WHITE), under: phone(19, -5, GLY.ok), vfx: [check(12, -2, GRN2), ...gbits(2, -5, 6, 0)], ms: 200 },
      { view: FRONT, lh: [4, 3], rh: [20, 3], ...MOOD(GRN2), under: phone(19, -4, GLY.ok), vfx: [["burst", 26, -6, 3, GRN], ["dots", GRN, 3, 2, 26, 4, 7, -1, 28, 1]], fx: [["note", 24, -8, GRN]], ms: 220 },
      { view: FRONT, lh: [4, 2], rh: [20, 2], under: phone(19, -5, GLY.ok), vfx: [["burst", 5, -5, 3, GRN2]], ms: 220 },
      { view: FRONT, in: 1, ...MOOD(GRN), ms: 400 },
    ]),
    // The checks failed: sirens. He snaps the notebook shut, hides it behind his back (a corner sticks
    // out past the wing) and looks at the ceiling, whistling.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, ...(k < 2 ? RIGS : {}), head: k > 1 ? [-1, -1] : [1, 0],
      ...(k === 0 ? { dev: laptop(18, 11, code(1).map((l) => l.replace(/[gw]/g, "r"))) } : k === 1 ? { dev: shut(18, 17, 0) } : { under: shut(-4, 17, 0) }),
      ...MOOD(k % 2 ? COP : RED), vfx: [["dots", k % 2 ? RED : COP, 2, -4, 3, -4, 2, -3, 3, -3], ["dots", k % 2 ? COP : RED, 26, -4, 27, -4, 26, -3, 27, -3]],
      lamp: { x: k % 2 ? 0 : 28, y: 4, r: 10, c: k % 2 ? COP : RED }, fx: k === 0 ? [["bang", 12, -8, RED]] : k > 1 && k % 2 ? [["note", 22, -4, WHITE]] : [], ms: 200 })) },
    // An answer about to run out of time: turned to you, his smartwatch held up counting down, a boot tapping.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [21, 8], legs: k % 2 ? [TAP] : [],
      vfx: [...watch(19, 2, 4 - k), bang(27, -8, k > 1 ? RED : AMBER)], ...MOOD(k > 1 ? RED : AMBER), ms: 220 })) },
    // His desk rig at work beside him: Byte, then Ping, then Root.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = TK.bird("aegypius");
  HEADS[NAME] = { rows: [
    "..fff....", ".fffooo..", "ffffoGonn", "fffooqbbn", ".ffFFbB..", "..www....",
  ], pal: { f: "#4c3e54", F: "#33283a", o: "#b0bacb", G: GRN, n: "#e4ecf6", q: "#2a2d37", b: "#b0bacb", B: "#7a8496", w: "#6a5a74" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
// The Silicon Wing takes the Neon Hacker's old place in the roster, after the Chrome Cyborg.
{ const i = WARRIORS.findIndex((w) => w.name === "Silicon Wing"); const w = WARRIORS.splice(i, 1)[0];
  WARRIORS.splice(WARRIORS.findIndex((x) => x.name === "Chrome Cyborg") + 1, 0, w); }
