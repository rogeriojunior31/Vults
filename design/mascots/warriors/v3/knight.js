// Era I. The Carrion Knight's own clips, every one of them here. Who he is, in every clip: an old soldier,
// grim, dutiful and of few words. He moves like the plate he wears: heavy, deliberate, every move ends
// planted. His ember eyes are his voice (dim when he thinks, white-hot when he strikes, red when he
// threatens, out when he sleeps). The greatsword stands planted before him with both gauntlets on the
// pommel; when his hands have other work he lets go and it stands in the ground on its own ("bare",
// core.js), and the clips that speak to you turn his helm to you ("front"). The wind is always in his
// cape, and crows follow him: his crew is a war camp of them. Corvin, a big carrion crow, works the
// grindstone; Mag, a magpie, hoards the camp's loot on a pile; Jack, a jackdaw, hauls the red pennon up
// its pole.
{
  const NAME = "Carrion Knight";
  const STEEL = "#dfe6ee", STEEL2 = "#bcc6d2", SPARK = "#ffd25a", EMBER = "#ffb347", HOT = "#ffe7a0", WHITE = "#ffffff";
  const DIM = "#a8742a", OUT = "#3a2418", RAGE = "#ff3a2a", AMBER = "#ffb040", RED = "#c8402a", GREEN = "#7ad86a";
  const COP = "#3a6aff", SIREN = "#ff4a5a", CROW = "#2a2630", CROW2 = "#6a6478", BONE = "#e8e0c8", DIRT = "#8a7a5a";
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  const EYES = (c) => ({ recolor: { y: c } });

  // His arms: a plate arm (3 px, a step lighter than his iron) and a gauntlet; `up` shows the palm. A
  // drawn arm takes the hanging one's place in his "bare" view.
  const arm = (sx, sy, cols) => (x, y, up) => ({ drop: { chars: "AG", rows: [16, 22], cols }, draw: [["sleeve", sx, sy, x, y, "plateS", null, 1], ["glove", x, y, "iron", up]] });
  const LH = arm(6, 15, [4, 8]), RH = arm(20, 15, [18, 22]);
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const RESTL = [6, 21], RESTR = [20, 21];
  // The greatsword in his gauntlets, its grip at (hx, hy) and its point at `ang` (the planted one taken
  // up): both arms on it, or with `one`, the near one hanging.
  const SW = (hx, hy, ang, one) => ({ side: "bare", hide: "sgq", drop: { chars: "AG", rows: [16, 22], cols: one ? [18, 22] : [4, 22] },
    draw: [...(one ? [] : [["sleeve", 6, 15, hx - 1, hy, "plateS", null, 1]]), ["sleeve", 20, 15, hx, hy, "plateS", null, 1], ["weapon", hx, hy, ang], ["fist", hx, hy, "iron"]] });
  // The far gauntlet off the pommel while the near one keeps it (his drawn view, sword planted).
  const RHD = (x, y, up) => ({ drop: { chars: "m", rows: [16, 19], cols: [16, 24] }, draw: [["sleeve", 20, 15, x, y, "plateS", null, 1], ["glove", x, y, "iron", up]] });
  const VISOR = (dy) => ({ lift: { chars: "v", rows: [5, 10], dy } });

  // A key pose: { view, lh, rh: [x, y, up], ...any frame field }, and clips eased between them.
  const F = ({ view, lh, rh, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, rest);
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const step = (a, b) => F({ view: a.view, lh: a.lh || b.lh ? mix(a.lh, b.lh, 0.5, RESTL) : undefined, rh: a.rh || b.rh ? mix(a.rh, b.rh, 0.5, RESTR) : undefined, head: a.head, ms: 80 });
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

  // Props.
  const MAP = { r: "#6b4a2a", p: "#e8dcb8", l: "#a08a60", x: "#c8402a" };
  const bigMap = (open) => pix(16, 10, open
    ? ["r............r", "rpplpppppplppr", "rplpplpxppplpr", "rpppplppppplpr", "rplppppplpplpr", "rppplppppppppr", "r............r"]
    : ["rr", "rr", "rr", "rr", "rr", "rr", "rr"], MAP);
  const bigFlask = (x, y) => pix(x, y, [".ss.", ".dd.", "bbbb", "bBbb", "bBbb", "bbbb"], { s: STEEL, d: "#4a2a1a", b: "#7a4a2a", B: "#a8743a" });
  const rag = (x, y) => pix(x, y, ["rr.", "rRr", ".rr"], { r: "#a8262a", R: "#d84a3a" });
  const stone = (x, y) => pix(x, y, ["ww", "WW"], { w: "#8a8a96", W: "#5a5a66" });
  const horn = pix(22, 4, ["bb...", "bbbb.", ".bbbb", "...bb"], { b: BONE });
  const banner = pix(32, 27, ["rr", "rr", "r.", "w.", "w.", "w."], { r: RED, w: "#86603a" });
  // An hourglass in a wooden frame, its sand run down by n of three.
  const glass = (x, y, n) => pix(x, y, ["wwwww", "g" + ["sss", ".s.", "..."][n - 1] + "g", ".g" + (n < 3 ? "s" : ".") + "g.", "..s..",
    ".g" + (n > 1 ? "s" : ".") + "g.", "g" + [".s.", "sss", "sss"][n - 1] + "g", "wwwww"], { w: "#86603a", g: "#9ab0c0", s: "#e8c86a" });
  // A crow, 5 px: perched (k shifts its weight) or flying (wings up or down).
  const crow = (x, y, k, fly) => pix(x, y, fly ? (k ? ["c...c", ".cbc.", "..b.."] : ["..b..", ".cbc.", "c...c"]) : (k ? [".cc..", "ccbe.", ".cc..", "..o.."] : [".cc..", "ccbe.", ".ccc.", ".o.o."]), { c: CROW, b: CROW2, e: "#c8402a", o: "#55545f" });
  const DIRTL = [[21, 33, 25, 33], [25, 33, 27, 31], [27, 31, 31, 31], [31, 31, 33, 33]];
  const CL = { a: "#221a28", b: "#35293e", c: "#4c3c57", r: "#6a2030" };
  // The cape blown past the figure's edge (moving cells could not leave the grid).
  const capeFlap = (k) => pix(-3, 13, [
    ["...ab", "..abb", ".abbc", "abbbc", "abbcc", ".abcc", "..abc", "...ab"],
    ["....a", "...ab", "..abb", ".abbc", "abbcc", "abbcc", ".abbc", "..abr", "...ar"],
    ["..aab", ".abbb", "abbbc", "abbcc", "abccc", "abbcc", "abbcr", ".abrr", "..arr", "...a."],
  ][k], CL);
  const capeWing = (up, dy) => pix(-3, (up ? 6 : 12) + dy, up
    ? ["a......", "ab.....", "abb....", ".abbb..", "..abbcc", "...abcc", "....abc"]
    : ["....abc", "...abcc", "..abbcc", ".abbb..", "abb....", "ab.....", "a......"], CL);
  const TAP = { rows: [33, 35], cols: [15, 22], dy: -1 };

  // Attack: a two-handed overhead cut. The blade goes up behind the helm, eyes white-hot, a smear across,
  // the point bites the ground in sparks, and he draws it back to stand planted again.
  ACTIONS[NAME] = [
    P(SW(21, 10, -90), { lean: -1, ms: 220 }),
    P(SW(18, 8, -135), { lean: -1, ...EYES(WHITE), glow: 1, ms: 180 }),
    P(SW(26, 14, 0), { lean: 1, vfx: [["arc", 19, 15, 19, -150, 0, "#eef3f7", 3]], glow: 1, ms: 70 }),
    P(SW(25, 18, 45), { lean: 1, vfx: [["arc", 19, 15, 19, -60, 45, STEEL, 2]], ms: 80 }),
    P(SW(25, 19, 90), { lean: 1, vfx: [["burst", 25, 35, 4, SPARK]], ms: 140 }),
    P(SW(25, 19, 90), { lean: 1, vfx: [["puff", 27, 34, 2]], ms: 380 },),
    P(SW(19, 19, 90), { ms: 140 }),
    { ms: 400 },
  ];

  // Running a command: a charge with the greatsword levelled forward.
  RUN[NAME] = {
    back: { rows: [25, 35], cols: [6, 12], chars: "lnLf" }, front: { rows: [25, 35], cols: [15, 22], chars: "lnf" }, top: 25, dust: [6, 18],
    extra: SW(22, 17, -55),
  };

  // Idle: the wind comes up; his cape billows, a dead leaf blows past, and he turns his helm into it.
  IDLE[NAME] = idleOf([
    { vfx: [...capeFlap(0), ["dots", "#8a6a3a", 32, 6, 33, 6]], ms: 200 },
    { head: [1, 0], vfx: [...capeFlap(1), ["dots", "#8a6a3a", 26, 4, 27, 5]], ms: 220 },
    { head: [1, 0], vfx: [...capeFlap(2), ["dots", "#8a6a3a", 19, 2, 20, 2]], ms: 220 },
    { vfx: [...capeFlap(1), ["dots", "#8a6a3a", 11, 3, 12, 4]], ms: 220 },
    { head: [-1, 0], vfx: [...capeFlap(2), ["dots", "#8a6a3a", 4, 1, 5, 1]], ms: 220 },
    { head: [-1, 0], blink: 1, vfx: capeFlap(0), ms: 120 },
    { head: [-1, 0], ms: 400 },
  ]);

  // Done: he takes up the sword and drives it into the ground; the ground answers with a shockwave and a
  // crown of sparks, and his eyes flare.
  DONE[NAME] = [
    P(SW(21, 10, -90), { glow: 1, ms: 200 }),
    P(SW(21, 8, -90), { dy: -2, vfx: [["burst", 21, -4, 2, STEEL]], glow: 1, ms: 160 }),
    P(SW(20, 18, 90), { vfx: [["trail", 20, 4, 20, 16, STEEL2]], ms: 70 }),
    P(SW(20, 20, 90), { vfx: [["burst", 20, 34, 7, SPARK], ["ring", 20, 35, 7, 1, STEEL, false]], ...EYES(WHITE), glow: 1, ms: 160 }),
    P(SW(20, 20, 90), { vfx: [["ring", 20, 35, 12, 2, STEEL2, true], ["dots", SPARK, 10, 26, 30, 25, 6, 30, 33, 29, 14, 22, 27, 21]], ...EYES(WHITE), glow: 1, ms: 180 }),
    P(SW(20, 20, 90), { vfx: [["ring", 20, 35, 16, 2, "#55545f", true], ["dots", EMBER, 8, 30, 31, 31, 12, 25, 28, 24]], glow: 1, ms: 220 }),
    P(SW(20, 20, 90), { vfx: [["puff", 12, 34, 1], ["puff", 28, 34, 1]], glow: 1, ms: 300 }),
    P(SW(20, 20, 90), { head: [0, -1], ...EYES(HOT), glow: 1, ms: 600 }),
  ];

  // Sleep: asleep on his feet over the pommel, the embers gone dark, the cape stirring.
  SLEEP[NAME] = [
    { head: [0, 1], band: 1, blink: 1, ...EYES(OUT), fx: Z(14, -7), ms: 1400 },
    { head: [0, 1], blink: 1, ...EYES(OUT), fx: ZZ(14, -7), vfx: capeFlap(0), ms: 1400 },
    { head: [0, 1], band: 1, blink: 1, ...EYES(OUT), fx: Z(14, -7), ms: 1200 },
  ];

  // Approval: turned to you, he strikes his gauntlet on the pommel, again: a ring of steel, sparks and a
  // "!", his eyes flaring each time.
  APPROVAL[NAME] = [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: k % 2 ? [15, 15] : [17, 11], ...(k % 2 ? EYES(WHITE) : {}),
    vfx: k % 2 ? [["burst", 15, 16, 2, SPARK], ["arc", 15, 16, 5, -150, -30, STEEL2, 1]] : [], fx: [B(14, -7)], glow: k % 2, ms: k % 2 ? 160 : 260 }));

  // Search: a gauntlet shading the visor, he scans the field left and right; the embers flare: there.
  SEARCH[NAME] = keys(false, [
    { view: BARE, rh: [22, 4], ms: 200 },
    { view: BARE, rh: [22, 4], head: [-1, 0], in: 1, ms: 600 },
    { view: BARE, rh: [22, 4], head: [-1, 0], blink: 1, ms: 120 },
    { view: BARE, rh: [23, 4], head: [1, 0], lean: 1, in: 1, ms: 700 },
    { view: BARE, rh: [23, 4], head: [1, 0], lean: 1, ...EYES(WHITE), glow: 1, fx: [B(22, -8)], ms: 400 },
    { view: BARE, in: 1, ms: 300 },
  ]).frames;

  // Fail: his cut glances off, the sword is torn from his grip and falls flat; he goes down on one knee
  // and pounds the ground.
  const SWORD_FLAT = ["weapon", 14, 34, 0];
  FAIL[NAME] = [
    P(SW(21, 10, -90), { fx: [B(14, -7)], ms: 200 }),
    P(SW(24, 18, 45), { lean: 1, vfx: [["burst", 28, 22, 3, SPARK]], ms: 90 }),
    { side: "bare", hide: "sgq", draw: [["weapon", 26, 14, -20]], lean: 1, ...EYES(RAGE), ms: 100 },
    { side: "bare", hide: "sgq", draw: [SWORD_FLAT], vfx: [["burst", 21, 34, 3, STEEL2]], lean: 1, ms: 110 },
    ...SHAKE(P(BARE, { hide: "sgq", draw: [SWORD_FLAT], fx: [["vein", 22, -3]], glow: 1 }), 4, 70),
    P(BARE, { hide: "sgq", draw: [SWORD_FLAT], sink: { by: 2 }, ms: 90 }),
    P(BARE, { hide: "sgq", draw: [SWORD_FLAT], sink: { by: 4 }, vfx: [["puff", 8, 34, 1], ["puff", 22, 34, 1]], ms: 160 }),
    ...[31, 33, 31, 33].map((y, k) => P(BARE, RH(24, y), { hide: "sgq", sink: { by: 4 }, draw: [SWORD_FLAT], ...(k % 2 ? { vfx: [["burst", 25, 35, 2, "#d4ccb2"]], dy: 1 } : {}), ms: 120 })),
    ...DOWN(14, -7, P(BARE, { hide: "sgq", draw: [SWORD_FLAT], sink: { by: 4 }, ...EYES(DIM) })),
  ];

  // Hello: turned to you, the knight's salute: the blade raised before his visor, swept down to his side,
  // and a slow bow.
  HELLO[NAME] = [
    { side: "front", ms: 160 },
    P(SW(14, 13, -90), { side: "front", ms: 200 }),
    P(SW(14, 12, -90), { side: "front", ...EYES(WHITE), vfx: [["burst", 14, 0, 2, STEEL]], glow: 1, ms: 420 }),
    P(SW(20, 20, 60), { side: "front", vfx: [["arc", 14, 14, 9, -90, 60, STEEL2, 1]], ms: 90 }),
    P(SW(20, 21, 70), { side: "front", head: [0, 1], lean: 1, ms: 520 }),
    P(SW(20, 21, 70), { side: "front", head: [0, 1], lean: 1, blink: 1, ms: 120 }),
    { side: "front", ms: 300 },
  ];

  // His crew: a war camp of crows on the right of him. Corvin, a big carrion crow, turns the grindstone
  // with one foot and holds a spare blade to it, sparks flying; two adds Mag, a magpie (white belly, long
  // tail), hopping in with something shiny for her loot pile; three adds Jack, a jackdaw with a grey nape,
  // hauling on a rope that runs the red pennon up its pole. The subagent clip is Corvin flying in and
  // landing at the grindstone.
  const corvin = (x, y, k) => pix(x, y, k ? ["..ccc..", ".ccccbe", "cccccc.", ".ccccc.", "..c.c.."] : ["..ccc..", ".ccccbe", "cccccc.", ".cccc..", ".c..c.."], { c: CROW, b: CROW2, e: "#c8402a" });
  const corvinFly = (x, y, k) => pix(x, y, k ? ["cc...cc", ".cc.cc.", "..cbe..", "...c..."] : ["..cbe..", ".cccc..", "cc...cc"], { c: CROW, b: CROW2, e: "#c8402a" });
  const wheel = (k) => pix(43, 28, k ? [".sss.", "sSsSs", "ssHss", "sSsSs", ".sss."] : [".sss.", "ssSss", "sSHSs", "ssSss", ".sss."], { s: "#8a8a96", S: "#5a5a66", H: "#3a2418" })
    .concat(pix(42, 33, ["w.....w", "w.....w"], { w: "#5e4024" }));
  const spare = (k) => [["trail", 37, 27 + k, 44, 29, STEEL2], ["dots", "#e8dcb8", 36, 27 + k]];
  const mag = (x, y, k) => pix(x, y, k ? ["..kk...", ".kkkb..", "kkwwk..", "..ww.tt", "..o.o.."] : ["..kk...", ".kkkb..", "kkwwktt", "..ww...", ".o..o.."], { k: "#1a1a26", b: "#2a4a8a", w: "#f0f0f4", t: "#2a3a6a", o: "#55545f" });
  const loot = (n) => pix(30, 34 - Math.min(n, 2), ["..g..", ".gsg.", "gsgsg"].slice(-Math.min(n + 1, 3)), { g: "#f2cc5a", s: STEEL2 });
  const jack = (x, y, k) => pix(x, y, [k ? ".nk.." : ".nk..", "nnkkp", ".kkk.", k ? "..k.." : ".k.k."], { n: "#8a8a96", k: "#22222c", p: "#e8e8f0" });
  const pole = (h) => [["trail", 55, 13, 55, 34, "#5e4024"], ["dots", "#5e4024", 55, 14, 55, 16, 55, 18, 55, 20, 55, 22, 55, 24, 55, 26, 55, 28, 55, 30, 55, 32],
    ...pix(56, 30 - h, ["rrr", "rr.", "r.."], { r: RED }), ["dots", "#b0945a", 54, 31 - h, 53, 33]];
  const camp = (n, f) => {
    const out = [...wheel(f % 2), ...corvin(37, 24, f % 2), ...spare(f % 2)];
    if (f % 2) out.push(["dots", SPARK, 41, 26, 40, 24, 42, 25]);
    if (n >= 2) {
      const hop = [[52, 30], [47, 29], [42, 30], [36, 30], [34, 30], [40, 29], [46, 30], [52, 30]][f];
      out.push(...loot(Math.floor(f / 3) + 1), ...mag(hop[0] - 6, hop[1], f % 2), ...(f < 4 ? [["dots", "#f2cc5a", hop[0] - 6, hop[1] + 1]] : []));
    }
    if (n === 3) out.push(...pole([0, 2, 4, 6, 8, 10, 12, 12][f]), ...jack(56, 31, f % 2));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => ({ head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0,
    vfx: camp(n, f), fx: n === 3 && f === 6 ? [["note", 50, 6, STEEL]] : [], ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: head bowed over the pommel, the embers dim, the far gauntlet drumming on the guard.
    think: { loop: true, frames: [15, 14, 15, 14].map((y, k) => P(RHD(18, y), { head: [0, 1], ...EYES(DIM), fx: [["dot", 25, -2, STEEL], ...(k ? [["dot", 27, -4, STEEL]] : []), ...(k > 1 ? [["dot", 29, -6, STEEL]] : [])], ms: k === 3 ? 500 : 240 }))
      .concat([P(RHD(18, 15), { head: [0, 1], blink: 1, ms: 140 })]) },
    // Reading: he lets the sword stand and unrolls a war map in both gauntlets; the red cross blinks.
    read: keys(true, [
      { view: BARE, lh: [16, 13], rh: [17, 13], head: [1, 1], vfx: bigMap(false), ms: 200 },
      { view: BARE, lh: [16, 13], rh: [29, 13], head: [1, 1], vfx: bigMap(true), ms: 600 },
      { view: BARE, lh: [16, 13], rh: [29, 13], head: [1, 2], vfx: bigMap(true), ms: 600 },
      { view: BARE, lh: [16, 13], rh: [29, 13], head: [1, 2], vfx: [...bigMap(true), ["burst", 23, 12, 1, WHITE]], ...EYES(HOT), ms: 300 },
      { view: BARE, lh: [16, 13], rh: [29, 13], head: [1, 1], vfx: bigMap(true), blink: 1, ms: 120 },
    ]),
    // Asking: he scratches the helm with a gauntlet under a steel "?".
    question: keys(true, [
      { view: BARE, rh: [19, 1], head: [1, 0], fx: [["ask", 14, -7, STEEL]], in: 1, ms: 200 },
      { view: BARE, rh: [20, 0], head: [1, 0], fx: [["ask", 14, -7, STEEL]], ms: 200 },
      { view: BARE, rh: [19, 1], head: [1, 0], fx: [["ask", 14, -8, STEEL]], ms: 200 },
      { view: BARE, rh: [20, 0], head: [1, 0], fx: [["ask", 14, -8, STEEL]], ms: 200 },
      { view: BARE, head: [1, 0], fx: [["ask", 14, -7, STEEL]], in: 1, blink: 1, ms: 120 },
      { view: BARE, head: [1, 0], fx: [["ask", 14, -7, STEEL]], ms: 500 },
    ]),
    // Listening: turned to you, a gauntlet cupped at the side of the helm, the sound coming in.
    listen: { loop: true, frames: [
      F({ view: FRONT, lh: [7, 6], vfx: [["arc", 3, 7, 7, -40, 40, STEEL2, 1], ["arc", 3, 7, 5, -40, 40, STEEL, 1]], ms: 260 }),
      F({ view: FRONT, lh: [7, 6], vfx: [["arc", 3, 7, 4, -40, 40, WHITE, 1]], ms: 260 }),
      F({ view: FRONT, lh: [7, 6], head: [-1, 0], ...EYES(HOT), ms: 500 }),
      F({ view: FRONT, lh: [7, 6], head: [-1, 0], blink: 1, ms: 120 }),
    ] },
    // Speaking: turned to you, the voice comes out of the visor, the embers flaring on each word and an
    // open gauntlet driving the point home.
    speak: { loop: true, frames: [
      F({ view: FRONT, fx: [["talk", 21, -4, STEEL]], ...EYES(WHITE), glow: 1, ms: 160 }),
      F({ view: FRONT, rh: [22, 14, 1], band: 1, fx: [["talk", 21, -4, STEEL]], ms: 140 }),
      F({ view: FRONT, rh: [23, 12, 1], fx: [["talk", 21, -4, STEEL2]], ...EYES(WHITE), glow: 1, ms: 160 }),
      F({ view: FRONT, blink: 1, ms: 110 }), F({ view: FRONT, ms: 300 }),
    ] },
    // Dancing: a sword dance, the greatsword spun round the grip in one gauntlet as he steps side to side.
    dance: { loop: true, frames: [
      P(SW(21, 14, -90, 1), { dx: -1, fx: [["note", 4, -3, STEEL]], ms: 160 }),
      P(SW(21, 14, 0, 1), { vfx: [["arc", 21, 14, 9, -90, 0, STEEL2, 1]], ms: 120 }),
      P(SW(21, 14, 90, 1), { dx: 1, fx: [["note", 26, -3, STEEL]], ms: 160 }),
      P(SW(21, 14, 180, 1), { vfx: [["arc", 21, 14, 9, 90, 180, STEEL2, 1]], ms: 120 }),
    ] },
    // Swallowing (a dropped file): the visor lifts and he drinks from a hip flask.
    swallow: keys(false, [
      { view: BARE, rh: [22, 15], vfx: bigFlask(23, 11), ms: 220 },
      { view: BARE, rh: [23, 9], head: [0, -1], ...VISOR(-1), vfx: bigFlask(24, 4), in: 1, ms: 200 },
      { view: BARE, rh: [23, 8], head: [0, -1], ...VISOR(-1), band: 1, vfx: bigFlask(24, 2), ms: 320 },
      { view: BARE, rh: [23, 9], head: [0, -1], ...VISOR(-1), vfx: bigFlask(24, 4), ms: 160 },
      { view: BARE, rh: [22, 15], vfx: bigFlask(23, 11), blink: 1, in: 1, ms: 120 }, { view: BARE, ms: 400 },
    ]),
    // Preening: a red cloth in his gauntlet buffs the breastplate; the shine follows it and flashes.
    preen: keys(false, [
      { view: BARE, rh: [10, 14], head: [0, 1], vfx: rag(9, 13), in: 1, ms: 160 },
      { view: BARE, rh: [13, 15], head: [0, 1], vfx: [...rag(12, 14), ["dots", WHITE, 9, 14, 10, 14]], ms: 160 },
      { view: BARE, rh: [16, 14], head: [0, 1], vfx: [...rag(15, 13), ["dots", WHITE, 12, 15, 13, 15]], ms: 160 },
      { view: BARE, rh: [13, 15], head: [0, 1], vfx: [...rag(12, 14), ["dots", WHITE, 15, 14, 16, 14]], ms: 160 },
      { view: BARE, rh: [21, 17], vfx: [...rag(20, 16), ["burst", 12, 14, 3, WHITE]], glow: 1, ms: 240 },
      { view: BARE, blink: 1, in: 1, ms: 120 }, { view: BARE, ms: 400 },
    ]),
    // Startled: he jumps into guard, the greatsword snapped up before him, eyes white.
    startle: { loop: false, frames: [
      P(SW(23, 13, -45), { dy: -2, fx: [["bang", 15, -8]], ...EYES(WHITE), glow: 1, ms: 120 }),
      P(SW(23, 13, -45), { fx: [["bang", 15, -6]], vfx: [["burst", 30, 5, 2, STEEL]], ...EYES(WHITE), glow: 1, ms: 160 }),
      P(SW(23, 13, -45), { fx: [["bang", 15, -6]], glow: 1, ms: 500 }),
      P(SW(23, 13, -45), { blink: 1, ms: 120 }), P(SW(20, 18, 90), { ms: 140 }), { ms: 400 },
    ] },
    // Basking: leaning on the sword, eyes shut; the sun throws glints across his plate.
    sun: { loop: true, frames: [
      { lean: -1, head: [0, -1], blink: 1, vfx: [...SUNBALL, ["burst", 11, 2, 1, WHITE], ["burst", 19, 13, 1, WHITE]], ms: 600 },
      { lean: -1, head: [0, -1], blink: 1, band: 1, vfx: [...SUNBALL, ["burst", 20, 6, 1, WHITE], ["burst", 6, 13, 1, WHITE]], ms: 600 },
    ] },
    // Threatening: the greatsword hauled back over his shoulder, eyes burning red, trembling to strike.
    threat: { loop: true, frames: [
      P(SW(18, 8, -135), { lean: -1, ...EYES(RAGE), glow: 1, ms: 420 }),
      P(SW(18, 8, -135), { lean: -1, dx: 1, ...EYES(RAGE), fx: [["vein", 23, -4]], glow: 1, ms: 80 }),
      P(SW(18, 8, -135), { lean: -1, dx: -1, ...EYES(RAGE), fx: [["vein", 23, -4]], glow: 1, ms: 80 }),
      P(SW(18, 8, -135), { lean: -1, ...EYES("#ff6a3a"), vfx: [["burst", 8, -3, 1, STEEL]], glow: 1, ms: 360 }),
    ] },
    // Gaping: he props the visor up for air; steam breathes out of it.
    gape: keys(true, [
      { view: BARE, rh: [22, 6], ...VISOR(-1), in: 1, ms: 260 },
      { view: BARE, rh: [22, 5], ...VISOR(-2), blink: 1, vfx: [["puff", 26, 8, 1]], ms: 360 },
      { view: BARE, rh: [22, 5], ...VISOR(-2), blink: 1, vfx: [["puff", 28, 5, 2]], ms: 420 },
      { view: BARE, head: [0, -1], vfx: [["puff", 29, 2, 1]], in: 1, ms: 260 }, { view: BARE, ms: 500 },
    ]),
    // Taking off: he cannot fly, so he leaps, and the cape spreads and beats like wings.
    fly: { loop: true, frames: [
      { band: 1, ms: 200 },
      { dy: -3, vfx: capeWing(false, -3), ms: 120 },
      { dy: -6, vfx: capeWing(true, -6), ms: 140 },
      { dy: -7, vfx: capeWing(false, -7), ms: 140 },
      { dy: -7, vfx: capeWing(true, -7), ms: 140 },
      { dy: -5, vfx: capeWing(false, -5), ms: 140 },
      { dy: -2, vfx: capeFlap(2), ms: 120 },
      { band: 1, vfx: [["puff", 8, 34, 1], ["puff", 22, 34, 1]], ms: 200 }, { ms: 500 },
    ] },
    // Editing: the sword across his knee in one gauntlet, a whetstone run along the blade in the other;
    // sparks fly with each stroke.
    edit: { loop: true, frames: [21, 25, 29, 21, 26, 29].map((x, k) => P(BARE, LH(12, 24), RH(x, 21), { hide: "sgq", head: [1, 1],
      draw: [["weapon", 12, 24, 0], ["fist", 12, 24, "iron"]], vfx: stone(x, 19), fx: k % 3 === 1 ? [["spark", x + 2, 20]] : k % 3 === 2 ? [["star", x + 2, 19]] : [], blink: k === 5 ? 1 : 0, ms: k === 5 ? 200 : 150 })) },
    // Planning: he scratches the battle lines into the dirt with a gauntlet and plants a red pennon.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => F({ view: BARE, rh: [DIRTL[n - 1][2], 30], head: [1, 2], blink: k === 4 ? 1 : 0,
      vfx: [...DIRTL.slice(0, n).map(([a, b, c, d]) => ["trail", a, b, c, d, DIRT]), ["dots", DIRT, ...DIRTL.slice(0, n).flatMap(([a, b, c, d]) => [a, b, c, d])], ...(k === 4 ? banner : [])],
      ...(k === 4 ? EYES(HOT) : {}), ms: k === 3 ? 400 : 260 })) },
    // A helper sent: he raises a gauntlet and Corvin, a big carrion crow, comes in from far off, lands by
    // the grindstone and dips his head to him. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [22, 6, 1], head: [1, -1], vfx: wheel(0), ms: 300 }),
      ...[[58, 4], [53, 9], [47, 14], [42, 19]].map(([x, y], k) => F({ view: BARE, rh: k < 2 ? [22, 6, 1] : undefined, head: [1, k < 2 ? -1 : 0], vfx: [...wheel(0), ...corvinFly(x, y, k % 2)], ms: 140 })),
      F({ view: BARE, head: [1, 1], vfx: [...wheel(0), ...corvin(37, 24, 0), ["puff", 39, 29, 1]], ms: 220 }),
      F({ view: BARE, head: [1, 1], vfx: [...wheel(0), ...corvin(37, 25, 1)], ms: 260 }),
      F({ view: BARE, head: [1, 1], ...EYES(HOT), vfx: [...wheel(1), ...corvin(37, 24, 0), ...spare(0)], ms: 400 }),
    ] },
    // The web: he winds a war horn; the call rolls out, and far off another horn answers.
    web: { loop: true, frames: [
      F({ view: BARE, rh: [21, 7], vfx: horn, ms: 220 }),
      F({ view: BARE, rh: [21, 7], vfx: [...horn, ["arc", 27, 6, 3, -50, 50, STEEL, 1]], ...EYES(HOT), ms: 180 }),
      F({ view: BARE, rh: [21, 7], vfx: [...horn, ["arc", 27, 6, 6, -50, 50, STEEL2, 1]], ms: 180 }),
      F({ view: BARE, head: [1, 0], vfx: [["arc", 40, 2, 8, 150, 210, STEEL2, 1]], ms: 220 }),
      F({ view: BARE, head: [1, 0], vfx: [["arc", 40, 2, 6, 150, 210, STEEL, 1]], fx: [["note", 28, -6, EMBER]], ms: 320 }),
      F({ view: BARE, blink: 1, ms: 200 }),
    ] },

    // Context nearly full: turned to you, crows come down on him one by one, on the pauldrons, the helm,
    // the pommel, and he sags under the weight, the embers dimming.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => ({ side: "front", head: [0, n >= 2 ? 1 : 0], band: n >= 2 ? 1 : 0, ...(n >= 2 ? { sink: { by: n - 1 } } : {}),
      ...EYES(n >= 3 ? DIM : EMBER), vfx: [...crow(4, 7, n % 2), ...(n >= 1 ? crow(19, 7, (n + 1) % 2) : []), ...(n >= 2 ? crow(11, -4, n % 2) : []), ...(n >= 3 ? crow(13, 12, 0) : [])], ms: n === 3 ? 600 : 400 })) },
    // A tool failed and the job goes on: the cut bites a hidden stone and jars his arms; he shakes the
    // gauntlet out, regrips, and the blade goes on.
    stumble: { loop: false, frames: [
      P(SW(21, 10, -90), { ms: 140 }),
      P(SW(25, 19, 90), { lean: 1, vfx: [["burst", 25, 34, 3, SPARK], ["dots", "#8a8a96", 28, 32, 30, 31]], fx: [["bang", 15, -6]], ms: 100 }),
      ...SHAKE(P(SW(25, 19, 90), { lean: 1, ...EYES(WHITE) }), 3, 70),
      P(SW(25, 19, 90, 1), BARE, LH(4, 14), { ms: 100 }), P(SW(25, 19, 90, 1), BARE, LH(3, 16), { ms: 100 }),
      P(SW(22, 16, 60), { ms: 160 }), P(SW(21, 10, -90), { ms: 200 }), { ms: 400 },
    ] },
    // Before he sleeps: the visor lifts on a long breath out, both arms stretch up, the plate creaking;
    // then the gauntlets come back to the pommel and the embers go out.
    yawn: keys(false, [
      { view: BARE, ms: 160 },
      { view: BARE, lh: [4, 3], rh: [22, 3], head: [0, -1], ...VISOR(-2), vfx: [["puff", 28, 5, 2]], in: 1, ms: 600 },
      { view: BARE, lh: [4, 2], rh: [22, 2], head: [0, -1], ...VISOR(-2), vfx: [["dots", "#8a8a96", 3, 0, 24, 0]], ms: 300 },
      { view: BARE, lh: [14, 16], rh: [16, 16], in: 1, ...EYES(DIM), ms: 300 },
      { head: [0, 1], band: 1, ...EYES(OUT), ms: 900 },
    ]),
    // The user stopped him: turned to you, he drives the sword down hard (sparks) and raises an open
    // gauntlet: halt. Embers amber, one nod.
    stopped: keys(false, [
      { view: FRONT, ms: 100 },
      { view: FRONT, lh: [3, 7, 1], ...EYES(AMBER), vfx: [["burst", 15, 34, 3, SPARK], ["dots", AMBER, 12, -6, 12, -5, 12, -4, 12, -3, 15, -6, 15, -5, 15, -4, 15, -3]], dy: 1, in: 1, ms: 400 },
      { view: FRONT, lh: [3, 7, 1], head: [0, 1], ...EYES(AMBER), vfx: [["dots", AMBER, 12, -6, 12, -5, 12, -4, 12, -3, 15, -6, 15, -5, 15, -4, 15, -3]], ms: 220 },
      { view: FRONT, lh: [3, 7, 1], ...EYES(AMBER), ms: 400 },
      { view: FRONT, in: 1, ms: 700 },
    ]),
    // Out of turns until the plan resets: he waits like a sentry over the pommel while an hourglass runs
    // at his feet, a crow hopping on the guard and a sabaton tapping.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ head: [1, 1], legs: k % 2 ? [TAP] : [], blink: k === 5 ? 1 : 0,
      vfx: [...glass(24, 28, Math.floor(k / 2) + 1), ...crow(k % 3 === 2 ? 17 : 16, 16 - (k % 2), k % 2)], ms: 340 })) },
    // The checks passed: turned to you, the greatsword thrust up to the sky, the cape blown out, crows
    // bursting up round him and sparks raining off the blade.
    celebrate: { loop: false, frames: [
      { side: "front", ms: 120 },
      P(SW(14, 6, -90), { side: "front", ...EYES(WHITE), vfx: [...capeFlap(1), ...crow(2, 20, 0, 1), ...crow(24, 18, 1, 1)], glow: 1, ms: 220 }),
      P(SW(14, 3, -90), { side: "front", dy: -1, ...EYES(WHITE), vfx: [...capeFlap(2), ["burst", 14, -10, 3, SPARK], ...crow(0, 12, 1, 1), ...crow(26, 10, 0, 1)], glow: 1, ms: 240 }),
      P(SW(14, 3, -90), { side: "front", ...EYES(HOT), vfx: [...capeFlap(1), ["dots", SPARK, 6, -2, 22, 0, 9, 4, 19, 6], ...crow(-2, 4, 0, 1), ...crow(28, 2, 1, 1)], fx: [["note", 24, -8, STEEL]], glow: 1, ms: 240 }),
      P(SW(14, 4, -90), { side: "front", vfx: [["dots", EMBER, 4, 8, 24, 10, 7, 14, 21, 16], ...crow(-4, -4, 1, 1), ...crow(30, -6, 0, 1)], ms: 240 }),
      P(SW(14, 4, -90), { side: "front", fx: [["star", 21, -4, GREEN]], ms: 300 }),
      { side: "front", ms: 400 },
    ] },
    // The checks failed: sirens. He bows over the pommel in sudden, deep prayer, helm
    // bowed, as the lights sweep red and blue across his plate; a crow on his helm caws.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...(k ? { head: [0, 2], band: 1, ...EYES(DIM) } : { head: [1, -1], ...EYES(WHITE) }),
      vfx: [["dots", k % 2 ? SIREN : COP, 2, 2, 3, 2, 2, 3, 3, 3], ["dots", k % 2 ? COP : SIREN, 25, 2, 26, 2, 25, 3, 26, 3], ...(k ? crow(12, k % 2 ? 1 : 0, k % 2) : [])],
      lamp: { x: k % 2 ? 0 : 28, y: 6, r: 11, c: k % 2 ? COP : SIREN }, fx: k === 0 ? [["bang", 12, -8, SIREN]] : k === 3 ? [["note", 18, -6, STEEL]] : [], ms: 200 })) },
    // An answer about to run out of time: turned to you, he points up at an hourglass hung over his head,
    // its sand nearly gone, his embers flickering and a sabaton tapping.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [21, 3], ...EYES(k % 2 ? AMBER : WHITE), legs: k % 2 ? [TAP] : [],
      vfx: glass(22, -9, k % 2 ? 3 : 2), fx: [B(28, -9)], ms: 200 })) },
    // His crow camp at work beside him: Corvin, then Mag, then Jack.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };
}
