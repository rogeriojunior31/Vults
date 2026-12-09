// Era I. The Dusk Hunter's own clips, every one of them here. Who he is, in every clip: a quiet stalker
// who hunts at dusk and wears the black wolf he once brought down, head and all. Half wolf in his ways:
// he sniffs the air, tilts his head at a sound, howls at the moon when he is pleased and growls when he
// is not; patient for a long time, then very fast. The wolf's ember eyes burn with his mood (dim when he
// sleeps, red-hot when he threatens). The moon is his clock and his sign: it cycles while he thinks,
// rises when he basks, and his crescent glaive throws a crescent of moonlight when he strikes. At rest
// the glaive stands in his near hand; when that hand has other work he puts it away ("bare", core.js),
// and the clips that speak to you turn his hood to you ("front"). His crew is a hunters' camp at
// nightfall: Tod, a fox, turns the roast on the spit; Brock, a badger, splits wood for the fire; Hoot,
// an owl, keeps watch on a post with a lantern.
{
  const NAME = "Dusk Hunter";
  const MOON = "#e8eeff", MOON2 = "#9aaad0", MOOND = "#2e3654", EYE = "#ff9a2a", HOTEYE = "#ffe08a", RAGE = "#ff3a2a";
  const FUR = "#22263a", FUR2 = "#3c4662", WINE = "#963038", MEAT = "#8a2a20", MEAT2 = "#c8563a", BONE = "#e8dcc0";
  const COP = "#3a6aff", SIREN = "#ff4a5a", GREEN = "#7ad86a", DIRT = "#5a4a3a", SWEAT = "#8ab4ff";
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});

  // His arms: a sleeve a step lighter than the coat, 3 px, and a leather hand; `up` shows the palm. The
  // near arm in profile, the far one behind it, and both arms of the front view, each over its own
  // hanging arm (or the arm on the glaive), which it drops.
  const ARM = "ulmCDF";
  const arm = (sx, sy, cols) => (x, y, up) => ({ drop: { chars: ARM, rows: [16, 26], cols }, draw: [["sleeve", sx, sy, x, y, "wineS", null, 1], ["glove", x, y, "leather", up]] });
  const RH = arm(15, 16, [14, 24]), LH = arm(8, 16, [3, 8]);
  const RHF = arm(18, 17, [14, 24]), LHF = arm(6, 17, [3, 8]);
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  // The glaive in his near hand, its grip at (hx, hy), the blade at `ang` (-90 is up); with `two` the
  // far hand holds the shaft too, a little below.
  const GL = (hx, hy, ang, two) => {
    const t = (ang * Math.PI) / 180, fx = Math.round(hx - Math.cos(t) * 4), fy = Math.round(hy - Math.sin(t) * 4);
    return { side: "bare", drop: { chars: ARM, rows: [16, 26], cols: [3, 24] },
      draw: [...(two ? [["sleeve", 8, 16, fx, fy, "wineS", null, 1]] : []), ["sleeve", 15, 16, hx, hy, "wineS", null, 1], ["weapon", hx, hy, ang],
        ...(two ? [["fist", fx, fy, "leather"]] : []), ["fist", hx, hy, "leather"]] };
  };
  // The same, turned to you: the glaive in his right hand at your right.
  const GLF = (hx, hy, ang) => ({ side: "front", drop: { chars: ARM, rows: [16, 26], cols: [14, 24] },
    draw: [["sleeve", 18, 17, hx, hy, "wineS", null, 1], ["weapon", hx, hy, ang], ["fist", hx, hy, "leather"]] });
  const STAND = [23, 21]; // where his hand holds the glaive upright in the front view
  const eyes = (y, Y) => ({ recolor: { y, Y } });
  const DIMEYES = eyes("#6a3216", "#9a5222"), HOTEYES = eyes(RAGE, HOTEYE);
  // The front ear in profile (or both, turned to you), flicked by `dy`.
  const EAR = (dy) => ({ moves: [{ chars: "defJ", rows: [0, 3], cols: [8, 13], dy }] });
  const EARS = (dy) => ({ moves: [{ chars: "defJ", rows: [0, 3], cols: [4, 7], dy }, { chars: "defJ", rows: [0, 3], cols: [18, 21], dy }] });
  // His face under the hood pulled down: only the wolf shows, and its eyes.
  const HIDDEN = { recolor: { R: FUR, r: FUR, s: FUR, t: FUR2, w: FUR, k: FUR, B: FUR2, p: FUR2, q: FUR } };

  // Props.
  const MOONS = [
    [".ddd.", "ddddd", "ddddd", "ddddd", ".ddd."],
    [".ddM.", "dddmM", "dddmM", "dddmM", ".ddM."],
    [".dMM.", "ddMMM", "ddmMM", "ddMMM", ".dMM."],
    [".MMM.", "MMMmM", "MMMMM", "MmMMM", ".MMM."],
  ];
  const moon = (x, y, phase) => pix(x, y, MOONS[phase], { d: MOOND, m: MOON2, M: MOON });
  // The crescent of moonlight his glaive throws.
  const wave = (x, y, dim) => pix(x, y, ["Mm..", ".Mm.", "..Mm", "..Mm", "..Mm", ".Mm.", "Mm.."], { M: dim ? MOON2 : MOON, m: dim ? MOOND : MOON2 });
  const print = (x, k) => pix(x, 34, ["p.p", ".p."], { p: k ? MOON2 : MOOND });
  const howl = (n) => [["arc", 21, 9, 3, -75, -15, MOON2, 1], ...(n > 1 ? [["arc", 21, 9, 6, -70, -20, MOON2, 1]] : []), ...(n > 2 ? [["arc", 21, 9, 9, -65, -25, MOOND, 1]] : [])];
  const hide = (n) => pix(15, 14, ["PPPPPPPP.", "PhhhhhhhP", "PhrrhhhhP", "PhhrhhhhP", "PhhhrrhhP", "PhhhhhrxP", ".PPPPPPPP"].map((r, i) => (n >= i ? r : r.replace(/[rx]/g, "h"))),
    { h: "#d8c094", P: "#8a6e50", r: "#a8262a", x: "#1a1014" });
  // An antler he carves notches into, n of them so far.
  const antler = (n) => pix(15, 17, ["o...o..", "oo.oo..", ".oooooo"].map((r, i) => (i === 2 ? r.slice(0, 7 - n) + "k".repeat(n) : r)), { o: BONE, k: "#6a5a44" });
  const knife = (x, y) => pix(x - 1, y - 3, ["..s", ".s.", "w.."], { s: "#cfd6e0", w: "#5e4024" });
  const meat = (x, y) => pix(x, y, ["Rr", "rR"], { r: MEAT, R: MEAT2 });
  const deer = pix(3, -4, ["...a...a.......", "....a.a........", "....bbb........", "...bbBbbbbbbbb.", "..bbbbbbbbbbbbb", "...b.b.....b.b.", "...b.......b..."], { a: BONE, b: "#8a5a32", B: "#1a1014" });
  const root = pix(20, 33, ["..rr.", "rr..r"], { r: "#5e4024" });
  const tally = (n) => ["dots", MOON2, ...[[25, 33], [25, 34], [27, 33], [27, 34], [29, 33], [29, 34]].slice(0, n * 2).flat()];
  const hill = pix(-4, -2, ["...hhhh..", ".hhhhhhhh", "hhhhhhhhh"], { h: MOOND });

  // Attack: the crescent of moonlight. He swings the glaive up behind him with both hands, brings it down
  // through a full arc, and the crescent leaves the blade and flies across the tile to cut far off.
  ACTIONS[NAME] = [
    P(GL(14, 21, 160, 1), { lean: -1, ms: 220 }),
    P(GL(13, 20, 175, 1), { lean: -1, glow: 1, ms: 200 }),
    P(GL(19, 11, -80, 1), { vfx: [["arc", 18, 15, 17, -170, -80, MOON2, 2]], glow: 1, ms: 60 }),
    P(GL(23, 15, 10, 1), { lean: 1, vfx: [["arc", 18, 15, 17, -110, 10, MOON, 2], ...wave(36, 10)], glow: 1, ms: 70 }),
    P(GL(23, 15, 10, 1), { lean: 1, vfx: [["trail", 34, 13, 42, 13, MOON2], ...wave(44, 10)], ms: 70 }),
    P(GL(23, 15, 10, 1), { lean: 1, vfx: [["trail", 42, 13, 51, 13, MOOND], ...wave(53, 10)], ms: 70 }),
    P(GL(22, 16, 10, 1), { vfx: [["burst", 57, 13, 6, MOON], ["ring", 57, 13, 4, 4, MOON2, false]], ms: 120 }),
    P(GL(22, 18, -40, 1), { vfx: [["ring", 57, 13, 7, 7, MOOND, true], ["puff", 57, 13, 2]], ms: 160 }),
    { ms: 380 },
  ];

  // Running a command: a long, low lope, the glaive carried slanted forward.
  RUN[NAME] = { back: { rows: [28, 34], cols: [6, 11] }, front: { rows: [28, 34], cols: [12, 18] }, top: 28, dust: [7, 15], extra: GL(22, 19, -65) };

  // Idle: he scents the air twice, the near ear flicks at something, and he shifts the glaive in his hand.
  IDLE[NAME] = idleOf([
    { head: [1, -1], ms: 220 }, { head: [1, -1], fx: [["dot", 22, 9]], ms: 140 }, { head: [1, -1], ms: 140 },
    { head: [1, -1], fx: [["dot", 23, 8]], ms: 140 }, { ms: 380 },
    P(EAR(1), { ms: 110 }), { ms: 140 }, P(EAR(1), { ms: 110 }), { head: [-1, 0], ms: 420 },
    { gear: [0, -1], ms: 180 }, { ms: 300 },
  ]);

  // Done: he howls at the moon. The glaive goes up, his head goes back, and the moon comes out full.
  DONE[NAME] = [
    P(GL(22, 14, -90), { ms: 140 }),
    P(GL(22, 11, -90), { head: [-1, -1], lean: -1, vfx: [...moon(2, -7, 2)], ms: 160 }),
    P(GL(22, 11, -90), { head: [-1, -2], lean: -1, blink: 1, vfx: [...moon(2, -7, 3), ...howl(1)], glow: 1, ms: 220 }),
    P(GL(22, 11, -90), { head: [-1, -2], lean: -1, blink: 1, vfx: [...moon(2, -7, 3), ...howl(2)], fx: [["note", 25, -4, MOON]], glow: 1, ms: 300 }),
    P(GL(22, 11, -90), { head: [-1, -2], lean: -1, blink: 1, vfx: [...moon(2, -7, 3), ...howl(3)], fx: [["note", 27, -7, MOON2]], glow: 1, ms: 400 }),
    P(GL(22, 13, -90), { head: [0, -1], vfx: [...moon(2, -7, 3), ["dots", MOON, 9, -10, 0, -6]], ms: 300 }),
    { vfx: moon(2, -7, 3), ms: 500 },
  ];

  // Sleep: he lies down curled in the pelt, the glaive beside him, the wolf's eyes burned down to coals.
  SLEEP[NAME] = [0, 1, 2, 3].map((k) => P(BARE, DIMEYES, { sink: { by: 5 }, head: [0, 1], band: k % 2 ? 0 : 1, blink: 1, fx: k % 2 ? ZZ(12, -2) : Z(12, -2),
    draw: [["weapon", 24, 33, 0]], ms: 1300 }));

  // Approval: turned to you, he lifts the glaive; the crescent flashes and a "!" of moonlight waits.
  APPROVAL[NAME] = [
    P(GLF(...STAND, -90), { ms: 140 }),
    P(GLF(23, 15, -90), { dy: -1, fx: [["star", 21, -8]], ms: 120 }),
    P(GLF(23, 15, -90), { glow: 1, fx: [["bang", 12, -7, MOON]], ms: 300 }),
    P(GLF(23, 15, -90), { glow: 1, fx: [["bang", 12, -7, MOON2], ["star", 21, -8]], ms: 300 }),
    P(GLF(23, 15, -90), { fx: [["bang", 12, -7, MOON]], ms: 300 }),
    P(GLF(23, 15, -90), { blink: 1, fx: [["bang", 12, -7, MOON2]], ms: 120 }),
  ];

  // Search: nose to the ground, he follows a trail; each paw print glows as he finds it, and at the
  // end his ears go up.
  SEARCH[NAME] = [
    P(GL(23, 21, -80), { sink: { by: 2 }, lean: 1, head: [1, 2], fx: [["dot", 23, 14]], vfx: print(24, 1), ms: 360 }),
    P(GL(23, 21, -80), { sink: { by: 2 }, lean: 1, head: [2, 2], vfx: [...print(24, 0), ...print(27, 1)], ms: 360 }),
    P(GL(23, 21, -80), { sink: { by: 2 }, lean: 1, head: [2, 2], fx: [["dot", 24, 14]], vfx: [...print(24, 0), ...print(27, 0), ...print(30, 1)], ms: 360 }),
    P(GL(23, 21, -80), { sink: { by: 2 }, lean: 1, head: [2, 2], blink: 1, vfx: [...print(24, 0), ...print(27, 0), ...print(30, 0)], ms: 140 }),
    P(GL(23, 21, -80), EAR(-1), { head: [1, 0], vfx: [...print(24, 0), ...print(27, 0), ...print(30, 0), ...print(33, 1)], fx: [["bang", 12, -7, MOON]], ms: 420 }),
    P(GL(23, 21, -80), { vfx: [...print(27, 0), ...print(30, 0), ...print(33, 1)], ms: 300 }),
  ];

  // Fail: he strikes and the blade bites into the ground. He hauls on it, his hands slip, and he sits
  // down hard beside his own glaive, stuck there.
  const STUCK = { draw: [["weapon", 27, 16, 70]] };
  FAIL[NAME] = [
    P(GL(20, 11, -100, 1), { lean: -1, ms: 180 }),
    P(GL(27, 16, 70, 1), { lean: 1, vfx: [["burst", 33, 34, 3, DIRT]], fx: [["bang", 12, -7]], ms: 100 }),
    ...SHAKE(P(GL(27, 16, 70, 1), { lean: -1 }), 4, 80),
    P(BARE, STUCK, RH(25, 12), { head: [-1, 0], blink: 1, ms: 160 }),
    ...DOWN(10, -1, P(BARE, STUCK, DIMEYES, { sink: { by: 5 }, head: [-1, 1] })),
  ];

  // Hello: turned to you, the glaive at his side, he raises his free hand, palm out, and his ears go up.
  HELLO[NAME] = [
    P(GLF(...STAND, -90), LHF(4, 10, 1), { ms: 180 }),
    P(GLF(...STAND, -90), LHF(3, 8, 1), EARS(-1), { ms: 200 }),
    P(GLF(...STAND, -90), LHF(4, 9, 1), EARS(-1), { ms: 200 }),
    P(GLF(...STAND, -90), LHF(3, 8, 1), { blink: 1, ms: 160 }),
    P(GLF(...STAND, -90), LHF(4, 10, 1), { ms: 260 }), { ms: 400 },
  ];

  // His crew: a hunters' camp at nightfall on the right of him. Tod, a fox sitting up, turns the
  // haunch on the spit over the fire; two adds Brock, a badger standing at a stump, splitting logs with
  // a hatchet; three adds Hoot, an owl on a branch overhead with a lantern hung under it, keeping watch,
  // its head turning. The subagent clip is Tod arriving at his howl.
  const FIREP = { R: "#a8261a", O: "#ec6a1e", Y: "#fbb43a", W: "#fff1a8" };
  const flames = (k, n) => pix(41, 34 - [0, 3, 5][n], [[], [".Y.", "OYO", "OWO"], ["..R..", ".ROR.", ".OYO.", "ROYOR", "OYWYO"]][n].map((r) => (k ? r.split("").reverse().join("") : r)), FIREP);
  const logs = pix(40, 33, ["xWxWxWx", ".XwXwX."], { x: "#3a2614", X: "#5e4024", w: "#86603a", W: "#ab8456" });
  const fire = (k, n = 2) => [...logs, ...(n ? flames(k, n) : [])];
  // Two forked posts and the bar, a haunch on it turned by the crank (k).
  const spit = (k) => pix(37, 23, [
    "y.........y.", "yy.......yy.", ".ysssssssssc", ".y..rRRr..y.", ".y..RrrR..y.", ".y...rR...y.", ".y........y.", ".y........y.", ".y........y.", ".y........y.", ".y........y.",
  ].map((r, i) => (k && i >= 3 && i <= 5 ? r.replace(/r/g, "t").replace(/R/g, "r").replace(/t/g, "R") : k && i === 2 ? r.replace("c", ".") + "" : r)), { y: "#5e4024", s: "#9aa2b0", c: "#5e4024", r: MEAT, R: MEAT2 });
  // Tod sitting up on his haunches, facing the fire, a paw on the crank; k moves the paw.
  const FOX = { o: "#c8561a", O: "#f0902e", w: "#f2ecdc", k: "#1a1014", d: "#7a3210" };
  const fox = (x, k, run) => pix(x, run ? 28 : 24, run
    ? (k ? ["........o.o.", "........oOo.", "ww..ooooowwk", "wOooooooow..", "...o.o..o.o."] : ["........o.o.", "........oOo.", "w...ooooowwk", "wwOoooooow..", "....o.oo..o."])
    : ["....o.o.", "....oOo.", "....okOO", "....oowwk", "...oow" + (k ? "w.o" : "wo."), "..ooow" + (k ? "w.." : "w.."), ".oooowww", "wooooww.", "wwOoo.o.", ".w.do.do"], FOX);
  // Brock standing at the stump, the hatchet up (k = 0) or down in the log (k = 1), chips flying.
  const BADGER = { g: "#9a9aa6", G: "#5a5a66", w: "#f2ecdc", k: "#1a1014", a: "#86603a", s: "#cfd6e0", l: "#ab8456", L: "#5e4024", c: "#ab8456" };
  const brock = (k) => [...pix(49, 22, k
    ? ["........", "........", "........", "..kwk...", ".kwwwk..", ".kwkwwk.", "..ggg.aa", ".ggGgga.", "gggGgg..", "gggGgg..", ".ggggg..", ".gg.gg..", ".kk.kk.."]
    : [".....s..", "....ssa.", "......a.", "..kwk.a.", ".kwwwka.", ".kwkwwk.", "..gggg..", ".ggGgg..", "gggGgg..", "gggGgg..", ".ggggg..", ".gg.gg..", ".kk.kk.."], BADGER),
    ...pix(56, k ? 29 : 29, k ? ["sll.l", "lLLLL", ".LLL.", ".LLL.", ".LLL.", "LLLLL"] : ["llll.", "LLLLL", ".LLL.", ".LLL.", ".LLL.", "LLLLL"], BADGER),
    ...(k ? [["dots", "#ab8456", 61, 27, 55, 26]] : [])];
  // Hoot on the branch overhead, its head turned (k: 0 to you, 1 left, 2 right), the lantern below.
  const OWL = { b: "#6a4a2a", B: "#b08a5a", c: "#d8c0a0", y: "#ffd25a", k: "#1a1014", t: "#4a3a2a", m: "#4a505e", l: "#fbb43a", L: "#fff1a8" };
  const hoot = (k, blink) => pix(48, 3, [
    "......b...b...",
    "......bbbbb...",
    "......" + (blink ? "bbbbb" : ["ykbky", "kybyb", "bybky"][k]) + "...",
    "......bBcBb...",
    "......bBcBb...",
    ".......BBB....",
    ".......k.k....",
    "tttttttttttttt",
    "..........t.m.",
    "............m.",
    "...........mLm",
    "...........lLl",
    "...........mmm",
  ], OWL);
  const camp = (n, f) => {
    const k = f % 2, out = [...fire(f, 2), ...spit(k), ...fox(29, k)];
    if (n >= 2) out.push(...brock(f % 4 < 2 ? 0 : 1));
    if (n === 3) out.push(...hoot([0, 0, 1, 1, 0, 2, 2, 0][f], f === 4));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => ({ head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0,
    vfx: camp(n, f), fx: n === 3 && f === 6 ? [["note", 56, 0, MOON2]] : [], ms: 220 })) });

  UNIQUE[NAME] = {
    // Thinking: leaning on the glaive, head down, he lets the moon go round its phases above him.
    think: { loop: true, frames: [0, 1, 2, 3].map((n) => ({ head: [0, 1], vfx: moon(14, -7, n), ms: n === 3 ? 600 : 380 }))
      .concat([{ head: [0, 1], blink: 1, vfx: moon(14, -7, 3), ms: 140 }]) },
    // Reading: a hide map in his far hand, the trail on it inked in red; he follows it to the cross.
    read: { loop: true, frames: [2, 3, 4, 5, 5].map((n, k) => P(BARE, LH(15, 18), RH(23, 17), { head: [1, 1], blink: k === 4 ? 1 : 0, vfx: hide(n), ms: k === 3 ? 700 : 420 })) },
    // Asking: he tilts his head like a wolf at a strange sound, one way and the other, ears up.
    question: { loop: true, frames: [
      P(EAR(-1), { head: [1, 0], fx: [["ask", 12, -7, MOON2]], ms: 260 }),
      P(EAR(1), { head: [-1, 0], fx: [["ask", 12, -7, MOON2]], ms: 260 }),
      P(EAR(-1), { head: [1, -1], fx: [["ask", 12, -8, MOON]], ms: 300 }),
      { head: [1, 0], blink: 1, fx: [["ask", 12, -7, MOON2]], ms: 400 },
    ] },
    // Listening: turned to you, ears up, he leans toward the sound and it comes in as rings.
    listen: { loop: true, frames: [
      P(EARS(-1), { vfx: [["arc", 31, 8, 6, 140, 220, MOON2, 1]], ms: 240 }),
      P(EARS(-1), { lean: 1, vfx: [["arc", 31, 8, 6, 140, 220, MOON2, 1], ["arc", 31, 8, 3, 145, 215, MOON, 1]], ms: 240 }),
      P(EARS(-1), { lean: 1, vfx: [["arc", 31, 8, 3, 145, 215, MOON, 1]], ms: 500 }),
      { blink: 1, ms: 120 },
    ].map((f) => P(FRONT, f)) },
    // Speaking: turned to you, few words and low; the wolf's eyes brighten with each.
    speak: { loop: true, frames: [
      { fx: [["talk", 20, -5, MOON2]], glow: 1, ms: 180 },
      { band: 1, fx: [["talk", 20, -5, MOON]], ms: 140 },
      { fx: [["talk", 20, -5, MOON2]], glow: 1, ms: 180 },
      { blink: 1, ms: 110 }, { ms: 320 },
    ].map((f) => P(FRONT, f)) },
    // Dancing: he whirls the glaive over his head, stepping side to side; the blade throws moonlight.
    dance: { loop: true, frames: [-90, 0, 90, 180].map((a, k) => P(GL(16, 5, a), { dx: [-1, 0, 1, 0][k], lean: [-1, 0, 1, 0][k],
      vfx: [["arc", 16, 5, 12, a - 70, a - 10, MOON2, 1]], ms: 170 })) },
    // Swallowing (a dropped file): he tosses a strip of meat up and snaps it out of the air.
    swallow: { loop: false, frames: [
      P(BARE, RH(21, 16), { vfx: meat(21, 13), ms: 220 }),
      P(BARE, RH(22, 10, 1), { vfx: meat(22, 4), ms: 120 }),
      P(BARE, RH(22, 12, 1), { head: [0, -1], vfx: meat(22, -2), ms: 140 }),
      P(BARE, RH(22, 14), { head: [1, -2], vfx: meat(20, 4), ms: 120 }),
      P(BARE, { head: [1, -1], band: 1, ms: 220 }),
      P(BARE, { head: [0, 0], fx: [["dot", 22, 13]], blink: 1, ms: 300 }), { ms: 400 },
    ] },
    // Preening: he combs the pelt with his fingers from the ears down; burrs and tufts of fur fall out.
    preen: { loop: false, frames: [
      P(LH(5, 6), { head: [-1, 0], ms: 260 }),
      P(LH(4, 12), { head: [-1, 1], vfx: [["dots", FUR2, 3, 15, 2, 17]], ms: 220 }),
      P(LH(4, 18), { head: [-1, 1], vfx: [["dots", FUR2, 2, 21, 3, 23], ["dots", "#8a7a40", 1, 19]], ms: 220 }),
      P(LH(3, 24), { head: [-1, 1], vfx: [["dots", FUR2, 1, 28, 3, 31], ["dots", "#8a7a40", 2, 26]], ms: 220 }),
      P(LH(4, 26), { head: [-1, 1], blink: 1, vfx: [["dots", FUR2, 1, 34, 3, 35]], ms: 260 }),
      { vfx: [["dots", FUR2, 0, 35, 4, 35]], ms: 400 },
    ] },
    // Startled: he leaps straight up, ears flat up, the wolf's eyes flaring; he lands crouched, glaive out.
    startle: { loop: false, frames: [
      P(EAR(-1), { dy: -3, glow: 1, fx: [["bang", 12, -9]], ms: 120 }),
      P(EAR(-1), { dy: -2, glow: 1, fx: [["bang", 12, -8]], ms: 100 }),
      P(GL(22, 17, -20, 1), HOTEYES, { sink: { by: 2 }, lean: 1, ms: 300 }),
      P(GL(22, 17, -20, 1), HOTEYES, { sink: { by: 2 }, lean: 1, head: [1, 0], ms: 200 }),
      P(GL(22, 18, -50, 1), { sink: { by: 1 }, blink: 1, ms: 160 }), { ms: 300 },
    ] },
    // Basking: under the risen moon he holds the glaive up so its crescent sits beside the real one,
    // eyes shut.
    sun: { loop: true, frames: [0, 1].map((k) => P(GL(21, 9, -90), { head: [0, -1], lean: -1, blink: 1, band: k, glow: k,
      vfx: [...moon(2, -7, 3), ["ring", 4, -5, 4 + k, 4 + k, MOOND, false]], ms: 700 })) },
    // Threatening: he crouches with the glaive levelled at you, the wolf's eyes red-hot, a growl shaking him.
    threat: { loop: true, frames: [
      P(GL(22, 17, 0, 1), HOTEYES, { sink: { by: 2 }, lean: 1, ms: 420 }),
      P(GL(22, 17, 0, 1), HOTEYES, { sink: { by: 2 }, lean: 1, dx: 1, fx: [["vein", 20, -3]], ms: 80 }),
      P(GL(22, 17, 0, 1), HOTEYES, { sink: { by: 2 }, lean: 1, dx: -1, fx: [["vein", 20, -3]], ms: 80 }),
      P(GL(22, 17, 0, 1), HOTEYES, { sink: { by: 2 }, lean: 1, vfx: [["dots", RAGE, 26, 9, 28, 8]], ms: 300 }),
    ] },
    // Gaping: a long yawn into the cold air, his breath a little cloud.
    gape: { loop: true, frames: [
      { head: [0, -1], lean: -1, blink: 1, ms: 300 },
      { head: [0, -1], lean: -1, blink: 1, vfx: [["puff", 23, 9, 1]], ms: 260 },
      { head: [0, -1], lean: -1, blink: 1, vfx: [["puff", 25, 7, 2]], ms: 260 },
      { head: [0, 0], vfx: [["puff", 27, 5, 1]], ms: 260 },
      { band: 1, ms: 200 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Editing: he carves notches into an antler with his knife, one cut at a time, bone chips flying.
    edit: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((n) => P(BARE, LH(15, 20), RH(n % 2 ? 21 : 22, n % 2 ? 19 : 16), {
      head: [1, 1], vfx: [...antler(Math.min(3, (n >> 1) + 1)), ...knife(n % 2 ? 21 : 22, n % 2 ? 19 : 16), ...(n % 2 ? [["dots", BONE, 24, 15, 26, 13]] : [])],
      fx: [],
      blink: n === 5 ? 1 : 0, ms: n % 2 ? 140 : 200 })) },
    // Planning: with the glaive's butt he scratches the hunt into the dirt, a trail to a cross.
    plan: { loop: true, frames: [0, 1, 2, 3, 4].map((n) => P(GL(18 + n * 2, 20, -90), { head: [1, 2], vfx: [["dots", DIRT, ...[19, 35, 21, 34, 23, 35, 25, 34, 27, 35].slice(0, n * 2 + 2)],
      ...(n === 4 ? [["dots", RAGE, 26, 33, 28, 33, 27, 34, 26, 35, 28, 35]] : [])], blink: n === 4 ? 0 : 0, ms: n === 4 ? 500 : 280 })) },
    // A helper sent: he howls, and Tod the fox comes trotting in from the dark to the cold fire pit, and
    // the fire catches. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      P(GL(22, 13, -90), { head: [-1, -2], lean: -1, blink: 1, vfx: [...howl(2), ...fire(0, 0), ...spit(0)], ms: 260 }),
      ...[56, 50, 44, 38, 32].map((x, k) => ({ head: [1, 0], vfx: [...fire(0, 0), ...spit(0), ...fox(x, k % 2, 1)], ms: 130 })),
      { head: [1, 1], vfx: [...fire(0, 1), ...spit(0), ...fox(29, 0)], ms: 220 },
      { head: [1, 1], vfx: [...fire(1, 2), ...spit(1), ...fox(29, 1)], ms: 260 },
      { head: [1, 0], vfx: [...fire(0, 2), ...spit(0), ...fox(29, 0)], ms: 400 },
    ] },
    // The web: he howls into the dark, and far off a wolf on a hill howls back under the moon.
    web: { loop: true, cw: AW, frames: [
      P(GL(22, 13, -90), { head: [-1, -2], lean: -1, blink: 1, vfx: howl(1), ms: 200 }),
      P(GL(22, 13, -90), { head: [-1, -2], lean: -1, blink: 1, vfx: howl(3), ms: 260 }),
      P(EAR(-1), { head: [1, 0], vfx: [...moon(52, 4, 3), ...pix(44, 16, ["......k..", ".....kk..", ".....kkk.", "....kkkk.", "...kkkk..", "..kkkkk..", ".kkkkkkk.", "hhhhhhhhhhhhhh", "hhhhhhhhhhhhhhh"], { k: FUR2, h: MOOND })], ms: 300 }),
      P(EAR(-1), { head: [1, 0], vfx: [...moon(52, 4, 3), ...pix(44, 16, ["......k..", ".....kk..", ".....kkk.", "....kkkk.", "...kkkk..", "..kkkkk..", ".kkkkkkk.", "hhhhhhhhhhhhhh", "hhhhhhhhhhhhhhh"], { k: FUR2, h: MOOND }), ["arc", 51, 17, 3, 200, 250, MOON2, 1], ["arc", 51, 17, 6, 205, 245, MOON2, 1]], ms: 400 }),
      P(EAR(-1), { head: [1, 0], blink: 1, vfx: moon(52, 4, 3), ms: 200 }),
    ] },

    // Context nearly full: turned to you, he carries a whole stag across his shoulders; his knees give,
    // sweat flies, and he sinks under it.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => P(FRONT, RHF(19, 9 + (n > 1 ? 1 : 0), 1), LHF(6, 9 + (n > 1 ? 1 : 0), 1), {
      vfx: [...deer, ...(n > 1 ? [["dots", SWEAT, 2, 4, 23, 3]] : [])], ...(n > 1 ? { sink: { by: n - 1 }, band: 1 } : {}), dx: n === 3 ? 1 : 0, ms: n === 3 ? 500 : 360 })) },
    // A tool failed and the job goes on: he trips on a root, catches himself on the glaive, and walks on.
    stumble: { loop: false, frames: [
      { vfx: root, ms: 140 },
      P(GL(25, 21, -70), { lean: 2, head: [2, 1], vfx: root, fx: [["bang", 12, -7]], ms: 120 }),
      P(GL(25, 22, -70), { lean: 1, sink: { by: 1 }, head: [1, 1], vfx: root, ms: 220 }),
      P(GL(24, 21, -80), { head: [-1, 0], vfx: root, ms: 200 }),
      { blink: 1, vfx: root, ms: 140 }, { ms: 400 },
    ] },
    // Before he sleeps: the glaive held across over his head in a long stretch, then he droops.
    yawn: { loop: false, frames: [
      { ms: 160 },
      P(GL(17, 5, 0, 1), { head: [0, -1], lean: -1, blink: 1, ms: 600 }),
      P(GL(17, 4, 0, 1), { head: [0, -1], lean: -1, blink: 1, vfx: [["puff", 24, 7, 1]], ms: 300 }),
      P(DIMEYES, { blink: 1, ms: 300 }),
      P(DIMEYES, { head: [0, 1], band: 1, blink: 1, ms: 900 }),
    ] },
    // The user stopped him: turned to you, he sets the glaive's butt down hard and raises his open hand.
    stopped: { loop: false, frames: [
      P(GLF(23, 18, -90), { ms: 160 }),
      P(GLF(...STAND, -90), { vfx: [["puff", 23, 34, 1]], fx: [["bang", 12, -7]], ms: 220 }),
      P(GLF(...STAND, -90), LHF(4, 10, 1), { ms: 400 }),
      P(GLF(...STAND, -90), LHF(4, 10, 1), { head: [0, 1], ms: 260 }),
      P(GLF(...STAND, -90), LHF(4, 10, 1), { ms: 500 }),
      { side: "front", ms: 700 },
    ] },
    // Out of turns until the plan resets: he leans on the glaive and keeps the count of the nights the
    // way hunters do, the moon crossing over and a tally scratched for each.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ head: [1, k < 3 ? -1 : 0], blink: k === 5 ? 1 : 0,
      vfx: [...moon(6 + k * 3, -7 + Math.abs(k - 2), [1, 2, 3, 3, 2, 1][k]), tally(Math.floor(k / 2) + 1)], ms: 380 })) },
    // The checks passed: turned to you, he thrusts the glaive up and howls; stars burst round the full moon.
    celebrate: { loop: false, frames: [
      P(GLF(...STAND, -90), { ms: 120 }),
      P(GLF(23, 10, -90), LHF(3, 8, 1), { dy: -1, vfx: moon(2, -7, 3), ms: 160 }),
      P(GLF(23, 10, -90), LHF(3, 8, 1), { head: [0, -1], blink: 1, vfx: [...moon(2, -7, 3), ["burst", 4, -5, 5, MOON]], glow: 1, fx: [["note", 26, -5, MOON]], ms: 200 }),
      P(GLF(23, 10, -90), LHF(3, 8, 1), { head: [0, -1], blink: 1, vfx: [...moon(2, -7, 3), ["burst", 4, -5, 7, MOON2], ["dots", MOON, 12, -9, 18, -7, 26, -9]], glow: 1, fx: [["note", 28, -8, MOON2]], ms: 220 }),
      P(GLF(23, 12, -90), LHF(4, 10, 1), { vfx: [...moon(2, -7, 3), ["dots", MOON2, 14, -3, 27, -2, 9, -1]], fx: [["star", 15, -8, GREEN]], ms: 260 }),
      P(GLF(...STAND, -90), { vfx: moon(2, -7, 3), ms: 400 },),
    ] },
    // The checks failed: sirens. He pulls the wolf's head down over his face and goes still as a rock;
    // only the ember eyes show, sliding from one light to the other.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...(k ? { ...HIDDEN, side: "bare", head: [k % 2 ? 1 : -1, 1], sink: { by: 2 } } : { head: [1, -1], fx: [["bang", 12, -8, SIREN]] }),
      vfx: [["dots", k % 2 ? SIREN : COP, 2, 2, 3, 2, 2, 3, 3, 3], ["dots", k % 2 ? COP : SIREN, 26, 2, 27, 2, 26, 3, 27, 3]], ms: 200 })) },
    // An answer about to run out of time: turned to you, he points at the moon going down behind the
    // hill and taps his foot.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => P(FRONT, GLF(...STAND, -90), LHF(3, 9, 1), { legs: k % 2 ? [{ rows: [33, 34], cols: [7, 11], dy: -1 }] : [],
      vfx: [...moon(-2, -7 + k, 3), ...hill], fx: [B(27, -8)], ms: 220 })) },
    // His camp at work beside him: Tod, then Brock, then Hoot.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };
}
