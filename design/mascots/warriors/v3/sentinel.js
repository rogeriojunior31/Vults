// Era I. The Ossuary Sentinel's own clips, every one of them here. Who he is, in every clip: an Andean
// condor who has kept the door of the bone-house so long the dead call him by name. Grave, patient,
// literal, proud of his post: he does not run, does not leave, and laughs only at the skull's jokes.
// The skull on his tower shield is Old Bones, a soldier he once stood beside: it is awake when he is
// not, its sockets light soul-green when it sees, its jaw chatters when it talks, and it whispers to
// him. The spear is his post: he plants it, salutes with it, levels it over the shield. The graves he
// keeps (a stone, its candle) are his clock: the candle burns down while he waits. When he must, he
// opens the condor's great wings, black with the white band. At rest the spear stands in his far hand;
// when that hand has other work he plants it behind him ("bare", core.js), and the clips that speak to
// you turn him to you ("front"). His waist sits under the shield (core.js) so his breath and lean carry
// the shield whole. His crew is the ossuary's night shift: Pip the rat digging with his little shovel,
// a bat hanging from the lantern post, and a small ghost with a candle.
{
  const NAME = "Ossuary Sentinel";
  const SOUL = "#9fe8d0", SOULD = "#5aa890", SOULW = "#e8fff6", BONEW = "#f2ecdc", BONEM = "#d4ccb2", BONED = "#a39a80";
  const GLARE = "#ff8a6a", BLOOD = "#e8463c", INK = "#1a1418", AMBER = "#ffb347", EMBER = "#6b4a2a";
  const COP = "#3a6aff", SIREN = "#ff4a5a", SWEAT = "#8ab4ff", GREEN = "#7ad86a", WOOD = "#5a3a22";
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});

  // His far arm: a sleeve a step lighter than the robe, 3 px, and a leather hand. It drops the arm it
  // replaces (on the spear in profile, hanging in "bare", at your left in "front").
  const ARM = "ulmCF";
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const DROP = { chars: ARM, rows: [13, 21], cols: [4, 8], to: "A" }, DROPF = { chars: ARM, rows: [13, 21], cols: [2, 6], to: "A" };
  const SP = (hx, hy, ang) => ({ side: "bare", drop: DROP, draw: [["sleeve", 7, 13, hx, hy, "duskS", null, 1], ["weapon", hx, hy, ang], ["fist", hx, hy, "leather"]] });
  const HAND = (hx, hy, up) => ({ side: "bare", drop: DROP, draw: [["sleeve", 7, 13, hx, hy, "duskS", null, 1], ["glove", hx, hy, "leather", up]] });
  const SPF = (hx, hy, ang) => ({ side: "front", drop: DROPF, draw: [["sleeve", 4, 13, hx, hy, "duskS", null, 1], ["weapon", hx, hy, ang], ["fist", hx, hy, "leather"]] });
  const STAND = [6, 18], STANDF = [2, 19]; // where his hand holds the spear upright
  // The spear stood in the ground behind him while his hand is busy.
  const PLANT = { draw: [["weapon", 1, 18, -90]] };

  // Old Bones, the skull on the shield: its sockets and its jaw, at the cells of the view, moved with
  // the shield when it moves (vfx ignore the frame's dx/dy and gear).
  const SKULL = { side: [0, 0], front: [0, 2] };
  const at = (v, dx, dy) => [SKULL[v][0] + dx, SKULL[v][1] + dy];
  const EYES = (c, v = "side", dx = 0, dy = 0, which = "lr") => {
    const [x, y] = at(v, dx, dy);
    return ["dots", c, ...(which.includes("l") ? [18 + x, 18 + y, 18 + x, 19 + y] : []), ...(which.includes("r") ? [21 + x, 18 + y, 21 + x, 19 + y] : [])];
  };
  const JAW = (v = "side", dx = 0, dy = 0) => { const [x, y] = at(v, dx, dy); return ["dots", INK, 19 + x, 21 + y, 20 + x, 21 + y, 19 + x, 22 + y, 20 + x, 22 + y, 21 + x, 22 + y]; };
  const DEAD = { recolor: { n: "#3a3238" } }; // the sockets gone dull: Old Bones playing an ordinary skull
  const FLUSH = { recolor: { H: "#a8505a", j: "#d07a80" } }; // a condor's bare head reddens
  const RAGE = { recolor: { H: "#a8505a", j: "#d07a80", e: "#ff3a2a", k: "#c8202a" } };

  // Props.
  // A grave he keeps: names carved down its face, `lines` of them so far; its candle burnt to `burn`.
  const STONE = { g: "#5e5a64", G: "#8e8a96", k: "#3a3640", d: "#3a3a2c" };
  const stele = (x, lines = 3) => pix(x, 20, [
    "..ggg..", ".gGGGg.", "gGGkGGg", "gGkkkGg", "gGGkGGg", "gGGkGGg", "gGGGGGg",
    lines > 0 ? "gGkkkGg" : "gGGGGGg", "gGGGGGg", lines > 1 ? "gGkkGGg" : "gGGGGGg", "gGGGGGg",
    lines > 2 ? "gGkGkGg" : "gGGGGGg", "gGGGGGg", "gGGGGGg", "ddddddd",
  ], STONE);
  const FLAME = { o: "#ff8a3a", y: "#ffd25a", w: "#e8e0c8", s: SOUL, S: SOULW };
  const candle = (x, f, burn = 0, soul) => pix(x, 15 + burn, [
    ...(burn > 4 ? [] : [f % 2 ? ".o." : "..o", f % 2 ? ".y." : ".y."].map((r) => (soul ? r.replace("o", "s").replace("y", "S") : r))),
    ...Array.from({ length: Math.max(1, 5 - burn) }, () => ".w."),
  ], FLAME);
  const LAMP = (x, burn = 0) => ({ lamp: { x: x + 1, y: 16 + burn, r: Math.max(4, 11 - burn), c: "#ffb050" } });
  // A skull cut into a cup, wine at its rim.
  const goblet = (x, y) => pix(x, y, ["rrrrr", "wkwkw", "wwwww", ".www."], { r: "#8a1a20", w: BONEW, k: INK });
  const bone = (x, y) => pix(x, y, ["w..w", ".ww.", "w..w"].map((r, i) => (i === 1 ? "wwww" : r)), { w: BONEM });
  // The condor's far wing, opened up from his back: black, the white band, the fingered tips.
  const WINGC = { c: "#4a4860", a: "#2e2c3a", W: "#f2f2f6", w: "#c4c4d0" };
  const WINGS = [
    ["c.c.c......", "c.c.c.c....", "cc.c.c.c...", "ccccc.c.c..", "cccccccc...", ".ccccccccc.", ".cWWWWWccc.", ".cwWWWWWcc.", "..cwWWWWcc.",
      "..cwWWWWcc.", "...cwWWWcc.", "...cawWWcc.", "....cawWcc.", "....caawcc.", ".....caacc.", "......cacc.", ".......cc..", ".......c..."],
    ["c.c.c.c.....", "cccccccc.c..", ".cccccccccc.", "..cWWWWWWccc", "..cwWWWWWWcc", "...cwwWWWWcc", "....caawwwcc", ".....caaaacc", ".......cccc."],
  ];
  // Raised (0) or spread back (1); `dy` follows the body when he leaves the ground (vfx ignore dy).
  const wing = (k = 0, dy = 0) => pix(-2, (k ? 3 : -8) + dy, WINGS[k], WINGC);
  // Both wings, turned to you, raised either side of his head.
  const wingsF = (dy = 0) => [...pix(-2, -8 + dy, WINGS[0], WINGC), ...pix(21, -8 + dy, WINGS[0].map((r) => [...r].reverse().join("")), WINGC)];
  const sunF = (k) => pix(12, -8, k ? [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."] : ["..s..", ".SSS.", "sSWSs", ".SSS.", "..s.."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" });
  // The souls of the ossuary: little green lights.
  const souls = (pts, c = SOUL) => ["dots", c, ...pts.flat()];

  // Attack: the thrust over the wall. The spear comes up over the shield's rim, he draws it back, the
  // skull's sockets flare, and he drives it out, a burst of soul-fire at the point.
  ACTIONS[NAME] = [
    P(SP(8, 11, 0), { ms: 200 }),
    P(SP(5, 11, 0), { lean: -1, vfx: [EYES(SOUL)], ms: 220 }),
    P(SP(14, 11, 0), { lean: 1, vfx: [EYES(SOULW), ["trail", 20, 11, 32, 11, SOULD]], glow: 1, ms: 60 }),
    P(SP(20, 11, 0), { lean: 1, dx: 1, vfx: [EYES(SOULW, "side", 1), ["burst", 39, 11, 4, SOUL], ["dots", SOULW, 40, 11]], glow: 1, ms: 120 }),
    P(SP(20, 11, 0), { lean: 1, dx: 1, vfx: [EYES(SOUL, "side", 1), ["burst", 40, 11, 6, SOULD], ["dots", SOUL, 46, 8, 47, 14, 44, 5, 45, 17]], ms: 160 }),
    P(SP(14, 11, 0), { vfx: [EYES(SOULD), ["dots", SOULD, 48, 7, 49, 15]], ms: 160 }),
    P(SP(8, 11, 0), { ms: 200 }),
    { ms: 360 },
  ];

  // Running a command: a sentry's double-time, the spear sloped back over his shoulder, the shield before him.
  RUN[NAME] = { back: { rows: [33, 35], cols: [5, 11] }, front: { rows: [33, 35], cols: [14, 20] }, top: 33, dust: [7, 16], extra: SP(7, 16, -108) };

  // Idle: on watch. He looks left, then right, and the skull's sockets look with him; he grounds the
  // spear with a tap, and gives the skull a small nod, which it returns.
  IDLE[NAME] = idleOf([
    { head: [-1, 0], vfx: [EYES(SOULD, "side", -1, 0)], ms: 500 }, { head: [-1, 0], blink: 1, ms: 120 },
    { head: [1, 0], vfx: [EYES(SOULD, "side", 1, 0)], ms: 500 },
    { dy: -1, ms: 140 }, { vfx: [["puff", 6, 35, 1]], ms: 200 },
    { head: [1, 1], ms: 240 }, { head: [1, 1], vfx: [JAW()], ms: 160 }, { ms: 300 },
  ]);

  // Done: the watch is kept. He raises the spear and grounds it hard; the stone rings, the souls of the
  // ossuary rise out of the ground all round him, and he opens the condor's wings over them.
  DONE[NAME] = [
    P(SP(6, 12, -90), { ms: 200 }),
    P(SP(6, 8, -90), { dy: -1, ms: 160 }),
    P(SP(6, 18, -90), { vfx: [["ring", 7, 35, 5, 1, BONEM, false], ["puff", 4, 34, 1], EYES(SOULW)], glow: 1, ms: 100 }),
    P(SP(6, 18, -90), { vfx: [["ring", 7, 35, 10, 2, BONED, true], ["burst", 7, 34, 3, BONEM], EYES(SOULW), souls([[2, 33], [12, 34], [26, 33]])], glow: 1, ms: 160 }),
    P(SP(6, 18, -90), { vfx: [...wing(1), EYES(SOUL), souls([[1, 28], [13, 30], [27, 27], [20, 33]]), ["ring", 7, 35, 13, 2, "#6b6250", true]], glow: 1, ms: 200 }),
    P(SP(6, 18, -90), { head: [0, -1], vfx: [...wing(0), EYES(SOUL), souls([[0, 20], [14, 24], [28, 19], [21, 27]]), souls([[3, 26], [26, 25]], SOULD)], glow: 1, ms: 240 }),
    P(SP(6, 18, -90), { head: [0, -1], vfx: [...wing(0), EYES(SOUL), souls([[1, 11], [15, 16], [29, 10], [22, 20]]), souls([[2, 18], [27, 17]], SOULD)], glow: 1, ms: 260 }),
    P(SP(6, 18, -90), { head: [0, -1], vfx: [...wing(0), EYES(SOULD), souls([[2, 2], [16, 7], [30, 1]], SOULD), souls([[23, 11]])], ms: 300 }),
    P(SP(6, 18, -90), { vfx: [...wing(1), souls([[17, -4], [29, -6]], SOULD)], ms: 260 }),
    P(SP(6, 18, -90), { ms: 600 }),
  ];

  // Sleep: he sleeps on his feet, head sunk in the ruff, the spear held still; Old Bones keeps the
  // watch for him, its sockets lit, looking one way and the other.
  SLEEP[NAME] = [0, 1, 2, 3].map((k) => ({ head: [1, 2], band: k % 2, blink: 1, fx: k % 2 ? ZZ(12, -2) : Z(12, -2),
    vfx: [EYES(k === 2 ? SOULW : SOUL, "side", [0, -1, 0, 1][k], 0)], ms: 1300 }));

  // Approval: turned to you, the spear grounded, he waits on your word; Old Bones' sockets beat amber
  // under the "!".
  APPROVAL[NAME] = [
    P(SPF(...STANDF, -90), { ms: 140 }),
    P(SPF(2, 17, -90), { dy: -1, vfx: [EYES(AMBER, "front", 0, -1)], fx: [["bang", 13, -7, AMBER]], glow: 1, ms: 300 }),
    P(SPF(...STANDF, -90), { vfx: [EYES(EMBER, "front"), ["puff", 2, 35, 1]], fx: [["bang", 13, -7, AMBER]], ms: 260 }),
    P(SPF(...STANDF, -90), { vfx: [EYES(AMBER, "front")], fx: [["bang", 13, -7, AMBER]], glow: 1, ms: 300 }),
    P(SPF(...STANDF, -90), { blink: 1, vfx: [EYES(EMBER, "front")], fx: [["bang", 13, -7, AMBER]], ms: 260 }),
  ];

  // Search: he raises the shield and Old Bones' sockets cast their light over the dark, low and high,
  // until something shines back.
  const BEAM = (x, y, gy = -1) => [EYES(SOULW, "side", 0, gy), ["trail", 21, 18 + gy, x, y, SOULD], ["trail", 21, 19 + gy, x, y + 2, SOULD], ["dots", SOUL, x, y, x, y + 1, x + 1, y + 1]];
  SEARCH[NAME] = [
    { gear: [0, -1], head: [1, 1], vfx: BEAM(34, 30), ms: 340 },
    { gear: [0, -1], head: [1, 0], vfx: BEAM(35, 20), ms: 340 },
    { gear: [0, -1], head: [1, -1], vfx: BEAM(34, 8), ms: 340 },
    { gear: [0, -1], head: [1, 0], blink: 1, vfx: BEAM(35, 16), ms: 200 },
    { gear: [0, -1], head: [1, 1], vfx: [...BEAM(33, 33), ["burst", 33, 33, 2, SOULW]], fx: [["bang", 13, -7, SOUL]], glow: 1, ms: 460 },
  ];

  // Fail: he grounds the spear and the old shaft snaps; the head falls, Old Bones' jaw drops, and he
  // sits down hard behind the shield, the broken shaft across his knees.
  const BROKE = pix(-1, 26, ["..zP", ".zPp", "zPp.", ".X..", "x..."], { z: "#eef3f7", P: "#cfd6e0", p: "#7d8796", X: WOOD, x: "#86603a" });
  FAIL[NAME] = [
    P(SP(6, 12, -90), { ms: 200 }),
    P(SP(6, 18, -90), { vfx: [["puff", 6, 35, 1], ["dots", BONEW, 6, 2, 7, 3]], fx: [["bang", 13, -7]], ms: 120 }),
    P(BARE, { drop: DROP, draw: [["sleeve", 7, 13, 7, 18, "duskS", null, 1], ["fist", 7, 18, "leather"]], vfx: [...BROKE, JAW()], ms: 200 }),
    ...SHAKE(P(BARE, { vfx: [...BROKE, JAW(), EYES(BLOOD)] }), 4, 70),
    ...DOWN(10, -1, P(BARE, { sink: { by: 4, above: 33 }, head: [-1, 1], vfx: [...BROKE, JAW("side", 0, 4), EYES(SOULD, "side", 0, 4)] })),
  ];

  // Hello: turned to you, he salutes with the spear, its head brought up before his face, and Old
  // Bones says hello too.
  HELLO[NAME] = [
    P(SPF(...STANDF, -90), { ms: 200 }),
    P(SPF(7, 12, -90), { ms: 200 }),
    P(SPF(9, 9, -90), { vfx: [EYES(SOUL, "front"), JAW("front")], fx: [["talk", 25, -4, BONEM]], ms: 240 }),
    P(SPF(9, 9, -90), { vfx: [EYES(SOUL, "front")], ms: 180 }),
    P(SPF(9, 9, -90), { blink: 1, vfx: [EYES(SOUL, "front"), JAW("front")], fx: [["talk", 25, -4, BONEM]], ms: 200 }),
    P(SPF(...STANDF, -90), { ms: 400 }),
  ];

  // His crew, the ossuary's night shift, on the right of him: Pip the rat digs a grave by the mound;
  // two adds the lantern post and the bat hanging under its arm; three adds a small ghost with a
  // candle, bobbing. The subagent clip is Pip arriving.
  const RAT = { g: "#6a6478", G: "#8e88a0", k: INK, n: "#e8a0a0", t: "#c88a90", s: "#86603a", S: "#a8b0bc" };
  const RATS = [
    ["..........S.", ".........sS.", "........s...", ".gg....s....", "gGGg..s.....", "gGGGgsg.....", ".gGGGGkn....", "..gGGGGgg...", "..gGGGGg....", "tt.gg.gg....", "..tt.n..n..."],
    ["............", "............", "............", ".gg.........", "gGGg........", "gGGGgg......", ".gGGGGkn....", "..gGGGGgsss.", "..gGGGGg..SS", "tt.gg.gg....", "..tt.n..n..."],
  ];
  const rat = (x, k) => pix(x, 25, RATS[k % 2], RAT);
  const DIRT = { d: "#4a3a2a", D: "#6a5440" };
  const mound = (k) => [...pix(42, 31, ["...dD...", ".dDDDd..", "dDDdDDdd", "dddddddd"], DIRT), ...(k % 2 ? [["dots", "#6a5440", 44, 27, 46, 25]] : [])];
  const POST = { w: WOOD, W: "#86603a", c: "#2a2830", s: SOUL, S: SOULW };
  // The lantern post: the arm reaches back over the grave Pip is digging, the lantern swinging on it.
  const post = (sw) => [
    ...pix(47, 4, ["WWWWWWWWWWWW", "...........w"], POST),
    ["dots", WOOD, ...Array.from({ length: 30 }, (_, i) => [58, 6 + i]).flat()],
    ["trail", 49, 5, 49 + sw, 9, "#2a2830"],
    ...pix(48 + sw, 10, [".c.", "csc", "cSc", "csc", ".c."], POST),
  ];
  const BAT = { b: "#2a2632", B: "#3e3a4a", e: "#ff5a5a" };
  // Hanging by its feet from the arm, wings wrapped, then opened in a stretch.
  const bat = (k) => pix(51, 5, k % 4 === 2 ? ["...b.b...", "b.bBBBb.b", "bBBBBBBBb", ".bBBBBBb.", "...BeB...", "....b...."] : ["...b.b...", "...bBb...", "..bBBBb..", "..bBBBb..", "...BeB...", "....b...."], BAT);
  const GHOST = { w: "#e8f0f4", W: "#b8c8d0", k: INK, o: "#ff8a3a", y: "#ffd25a" };
  const ghost = (k) => pix(51, 18 + [0, -1, -2, -1][k % 4], [".o....", ".y.ww.", ".wwwww.", "wwkwkw.", "wwwwwW.", "wwwwwW.", "wWwWwW.", "W.W.W.."], GHOST);
  const shift = (n, f) => {
    const out = [...mound(f), ...rat(31, f)];
    if (n >= 2) out.push(...post([0, 1, 0, -1][f % 4]), ...bat(f));
    if (n === 3) out.push(...ghost(f));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => ({ head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0,
    vfx: [...shift(n, f), ...(f % 4 === 1 ? [JAW()] : []), EYES(SOULD)], fx: f === 2 ? [["note", 22, -4, BONEM]] : [],
    ...(n >= 2 ? { lamp: { x: 49, y: 12, r: 9, c: SOUL } } : {}), ms: 220 })) });

  UNIQUE[NAME] = {
    // Thinking: he bends his head to Old Bones; its sockets light and the thought rises out of the
    // skull to him, dot by dot.
    think: { loop: true, frames: [
      { head: [1, 1], ms: 460 },
      { head: [1, 1], vfx: [EYES(SOUL), ["dots", SOULD, 20, 15]], ms: 360 },
      { head: [1, 1], vfx: [EYES(SOUL), ["dots", SOULD, 20, 15, 21, 12]], fx: [["dot", 18, -2, SOUL]], ms: 360 },
      { head: [1, 1], vfx: [EYES(SOUL), ["dots", SOULD, 21, 12]], fx: [["dot", 18, -2, SOUL], ["dot", 20, -4, SOUL]], ms: 360 },
      { head: [1, 1], vfx: [EYES(SOULW)], fx: [["dot", 18, -2, SOUL], ["dot", 20, -4, SOUL], ["dot", 22, -6, SOUL]], glow: 1, ms: 560 },
      { head: [1, 1], blink: 1, ms: 140 },
    ] },
    // Reading: the names on a grave he keeps, by its candle; Old Bones lights each name with its
    // sockets and he reads down the stone after it.
    read: { loop: true, frames: [27, 29, 31, 31].map((y, k) => P(LAMP(31), {
      head: [1, k < 2 ? 1 : 2], blink: k === 3 ? 1 : 0, vfx: [...stele(28), ...candle(30, k), ...(k < 3 ? [EYES(SOUL), ["trail", 22, 19, 29, y, SOULD], ["dots", SOUL, 30, y, 31, y, 32, y]] : [])],
      ms: k === 3 ? 160 : 520 })) },
    // Asking: he tilts his head one way, then the other, and Old Bones looks with him, one socket at a
    // time, over a "?".
    question: { loop: true, frames: [
      { head: [-1, 0], vfx: [EYES(SOUL, "side", 0, 0, "l")], fx: [["ask", 13, -7, BONEM]], ms: 420 },
      { head: [-1, 0], blink: 1, vfx: [EYES(SOUL, "side", 0, 0, "l")], fx: [["ask", 13, -8, SOUL]], ms: 140 },
      { head: [1, 0], vfx: [EYES(SOUL, "side", 0, 0, "r")], fx: [["ask", 13, -7, BONEM]], ms: 420 },
      { head: [1, 0], fx: [["ask", 13, -8, SOUL]], ms: 300 },
    ] },
    // Listening: he bends his head to the shield, and Old Bones whispers up to him.
    listen: { loop: true, frames: [
      { head: [1, 2], vfx: [EYES(SOUL)], ms: 300 },
      { head: [1, 2], vfx: [EYES(SOUL), JAW(), ["arc", 19, 17, 3, -150, -30, SOUL, 1]], ms: 260 },
      { head: [1, 2], vfx: [EYES(SOUL), ["arc", 19, 17, 3, -150, -30, SOUL, 1], ["arc", 19, 17, 6, -145, -35, SOULD, 1]], ms: 260 },
      { head: [1, 2], vfx: [EYES(SOUL), JAW(), ["arc", 19, 17, 6, -145, -35, SOULD, 1]], ms: 260 },
      { head: [1, 2], blink: 1, vfx: [EYES(SOULD)], ms: 160 },
      { head: [1, 2], vfx: [EYES(SOULD)], ms: 400 },
    ] },
    // Speaking: turned to you, he and Old Bones speak as one, its jaw keeping time with his words.
    speak: { loop: true, frames: [
      { vfx: [EYES(SOUL, "front"), JAW("front")], fx: [["talk", 22, -3, BONEM]], ms: 170 },
      { vfx: [EYES(SOUL, "front")], fx: [["talk", 22, -3, BONEM]], ms: 140 },
      { vfx: [EYES(SOUL, "front"), JAW("front")], fx: [["talk", 22, -3, SOUL]], ms: 170 },
      { blink: 1, vfx: [EYES(SOULD, "front")], ms: 110 }, { ms: 300 },
    ].map((f) => P(SPF(...STANDF, -90), f)) },
    // Dancing: the dance of the dead. He hops from foot to foot, the shield swinging, the spear
    // keeping the beat on the ground, and Old Bones' jaw chatters.
    dance: { loop: true, frames: [
      P(SP(6, 16, -90), { dy: -1, lean: -1, vfx: [EYES(SOUL, "side", -1, -1), JAW("side", -1, -1)], fx: [["note", 9, -8, BONEM]], ms: 200 }),
      P(SP(6, 18, -90), { vfx: [EYES(SOUL), ["dots", BONEM, 3, 35, 9, 35]], ms: 140 }),
      P(SP(6, 16, -90), { dy: -1, lean: 1, vfx: [EYES(SOUL, "side", 1, -1), JAW("side", 1, -1)], fx: [["note", 24, -5, SOUL]], ms: 200 }),
      P(SP(6, 18, -90), { vfx: [EYES(SOUL), ["dots", BONEM, 15, 35, 21, 35]], ms: 140 }),
    ] },
    // Swallowing (a dropped file): he raises a cup cut from a skull and drinks it with his head thrown
    // back; Old Bones looks on.
    swallow: { loop: false, frames: [
      P(HAND(11, 13), PLANT, { vfx: goblet(10, 9), ms: 260 }),
      P(HAND(16, 9), PLANT, { head: [-1, -1], vfx: goblet(16, 5), ms: 200 }),
      P(HAND(17, 8), PLANT, { head: [-1, -1], blink: 1, band: 1, vfx: [...goblet(17, 4), ["dots", "#8a1a20", 21, 8], EYES(SOUL)], ms: 360 }),
      P(HAND(16, 9), PLANT, { head: [-1, -1], blink: 1, vfx: [...goblet(16, 5), EYES(SOUL)], ms: 220 }),
      P(HAND(11, 13), PLANT, { vfx: goblet(10, 9), ms: 200 }),
      { blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Preening: he fluffs the white ruff round his neck, buries his head in it, and shakes out a
    // feather that Old Bones watches fall.
    preen: { loop: false, frames: [
      { head: [0, 1], lift: { chars: "wWg", rows: [9, 11], dy: -1 }, ms: 240 },
      { head: [-1, 2], lift: { chars: "wWg", rows: [9, 11], dy: -1 }, ms: 160 },
      { head: [1, 2], lift: { chars: "wWg", rows: [9, 11], dy: -1 }, vfx: [["dots", "#f2f2f6", 22, 9, 23, 9]], ms: 160 },
      { head: [-1, 2], lift: { chars: "wWg", rows: [9, 11], dy: -1 }, vfx: [["dots", "#f2f2f6", 27, 13, 28, 13], EYES(SOUL)], ms: 160 },
      { head: [0, 1], vfx: [["dots", "#f2f2f6", 28, 20, 29, 21], EYES(SOUL, "side", 0, 1)], ms: 260 },
      { blink: 1, vfx: [["dots", "#f2f2f6", 28, 34, 29, 34], EYES(SOUL, "side", 0, 1)], ms: 200 }, { ms: 400 },
    ] },
    // Startled: Old Bones shrieks first, sockets ablaze, and he jumps, his bare head flushing red,
    // the shield up.
    startle: { loop: false, frames: [
      { vfx: [EYES(BLOOD), JAW()], glow: 1, ms: 120 },
      P(FLUSH, { dy: -2, gear: [0, -1], vfx: [EYES(BLOOD, "side", 0, -3), JAW("side", 0, -3)], fx: [["bang", 13, -8]], glow: 1, ms: 140 }),
      P(FLUSH, { dy: -1, gear: [0, -1], vfx: [EYES(GLARE, "side", 0, -2)], fx: [["bang", 13, -7]], ms: 200 }),
      P(FLUSH, { head: [1, 0], vfx: [EYES(GLARE)], ms: 240 }),
      { head: [-1, 0], ms: 240 },
      { blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Basking: turned to you, he opens both wings to the sun like a condor on a crag, eyes shut.
    sun: { loop: true, frames: [0, 1].map((k) => P(SPF(...STANDF, -90), { head: [0, -1], blink: 1, band: k,
      vfx: [...wingsF(k), ...sunF(k)], lamp: { x: 14, y: -6, r: 24, c: "#ffd890" }, ms: 900 })) },
    // Threatening: shield up, the spear levelled over it at us; Old Bones glares red and his head flushes.
    threat: { loop: true, frames: [
      P(SP(13, 11, 0), RAGE, { gear: [1, -1], lean: 1, vfx: [EYES(BLOOD, "side", 1, -1), JAW("side", 1, -1)], ms: 500 }),
      P(SP(14, 11, 0), RAGE, { gear: [1, -1], lean: 1, vfx: [EYES(BLOOD, "side", 1, -1), JAW("side", 1, -1)], fx: [["vein", 21, -5]], glow: 1, ms: 160 }),
      P(SP(14, 11, 0), RAGE, { gear: [1, -1], lean: 1, dx: 1, vfx: [EYES(BLOOD, "side", 2, -1)], ms: 90 }),
      P(SP(13, 11, 0), RAGE, { gear: [1, -1], lean: 1, vfx: [EYES(GLARE, "side", 1, -1)], ms: 400 }),
    ] },
    // Gaping: a long gape, head thrown back, and Old Bones gapes with him.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 300 },
      { head: [0, -2], blink: 1, vfx: [JAW(), ["dots", INK, 19, 23, 20, 23], EYES(SOUL)], ms: 300 },
      { head: [0, -2], blink: 1, vfx: [JAW(), ["dots", INK, 19, 23, 20, 23], EYES(SOUL), ["dots", SOULD, 22, 15]], ms: 300 },
      { head: [0, -1], blink: 1, vfx: [JAW()], ms: 240 },
      { ms: 160 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Flying (his take-off; the change into the bird is shared): the great wings open, two heavy beats,
    // and he lifts off the ground in a ring of bone-dust.
    fly: { loop: true, frames: [
      P(SP(6, 18, -90), { vfx: [...wing(1)], ms: 220 }),
      P(SP(6, 18, -90), { vfx: [...wing(0)], ms: 160 }),
      P(SP(6, 18, -90), { dy: -2, vfx: [...wing(1, -2), ["ring", 13, 35, 8, 1, BONED, true], ["puff", 4, 34, 1], ["puff", 22, 34, 1]], ms: 160 }),
      P(SP(6, 18, -90), { dy: -4, vfx: [...wing(0, -4), ["ring", 13, 35, 11, 2, "#6b6250", true]], ms: 200 }),
      P(SP(6, 18, -90), { dy: -6, vfx: [...wing(1, -6)], ms: 220 }),
      P(SP(6, 18, -90), { dy: -5, vfx: [...wing(0, -5)], ms: 220 }),
      P(SP(6, 18, -90), { dy: -2, vfx: [...wing(1, -2)], ms: 200 }),
      { band: 1, vfx: [["puff", 6, 35, 1], ["puff", 20, 35, 1]], ms: 200 }, { ms: 500 },
    ] },
    // Editing: he carves a new name into the grave with his spear's point, chips of stone flying.
    edit: { loop: true, frames: [[1, 0], [1.5, 1], [2, 0], [3, 1], [3, 0], [3, 2]].map(([n, k], i) => P(SP(k % 2 ? 17 : 16, 20, 30), LAMP(31), {
      head: [1, 1], blink: i === 5 ? 1 : 0, vfx: [...stele(28, n), ...candle(30, i), ...(k === 1 ? [["dots", BONEM, 33, 25, 35, 23]] : [])], ms: k === 1 ? 140 : 200 })) },
    // Planning: Old Bones lifts bones out of the ground on its soul-light and lays them out in a pattern
    // only the dead read; he nods each one into place, and when it is done the sockets flare.
    plan: { loop: true, cw: AW, frames: [0, 1, 2, 3].map((n) => ({
      head: [1, n % 2 ? 2 : 1], vfx: [EYES(n === 3 ? SOULW : SOUL), ...[30, 35, 40].slice(0, n).flatMap((x) => bone(x, 33)),
        ...(n < 3 ? [["trail", 22, 19, 31 + n * 5, 30, SOULD], ...bone(30 + n * 5, 29)] : [["ring", 36, 34, 7, 1, SOULD, false], ["dots", SOUL, 31, 31, 36, 30, 41, 31]])],
      glow: n === 3 ? 1 : 0, ms: n === 3 ? 600 : 360 })) },
    // A helper sent: he whistles, and Pip the rat comes running with his shovel, stops by the mound and
    // starts to dig. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      { head: [1, -1], vfx: [...mound(0)], fx: [["note", 22, -4, BONEM]], ms: 260 },
      ...[56, 48, 40, 33].map((x, k) => ({ head: [1, 0], vfx: [...mound(0), ...rat(x, 1), ["dots", "#6a5440", x + 10, 35]], ms: 130 })),
      { head: [1, 0], vfx: [...mound(0), ...rat(31, 1)], ms: 240 },
      { head: [1, 1], vfx: [...mound(1), ...rat(31, 0), JAW()], ms: 260 },
      { head: [1, 1], vfx: [...mound(0), ...rat(31, 1), EYES(SOULD)], ms: 400 },
    ] },
    // The web: souls go out from Old Bones' sockets into the dark and come back with word; his eye
    // catches it.
    web: { loop: true, frames: [
      { vfx: [EYES(SOUL)], ms: 200 },
      { vfx: [EYES(SOUL), ["arc", 20, 19, 9, -40, 40, SOUL, 1]], ms: 160 },
      { vfx: [EYES(SOULD), ["arc", 20, 19, 13, -40, 40, SOULD, 1]], ms: 160 },
      { vfx: [EYES(SOULD), ["dots", SOUL, 34, 14, 33, 24]], ms: 220 },
      { recolor: { e: GLARE }, vfx: [EYES(SOULW), ["arc", 20, 19, 10, 140, 220, SOUL, 1]], glow: 1, ms: 300 },
      { blink: 1, ms: 200 },
    ] },

    // Context nearly full: turned to you, the spear stood beside him, he carries a coffin on his head,
    // his hand steadying it; his knees give, sweat flies, and he sinks under it.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => { const y = n > 1 ? 1 : 0; return {
      side: "front", drop: DROPF, draw: [["weapon", 0, 19, -90], ["sleeve", 4, 13, 6, 1 + y, "duskS", null, 1], ["fist", 6, 1 + y, "leather"]],
      vfx: [...pix(4, -3 + y, ["..DDDDDDDDDDDD..", ".DEEEEEoEEEEEEED.", "DEEEEEoooEEEEEEED", ".DDDDDDDDDDDDDDD."], { D: "#3a2a1a", E: "#6e4a30", o: BONEW }),
        ...(n > 1 ? [["dots", SWEAT, 22, 4, 7, 6]] : [])], ...(n > 1 ? { sink: { by: n - 1, above: 33 }, band: 1 } : {}), dx: n === 3 ? 1 : 0, ms: n === 3 ? 500 : 360 }; }) },
    // A tool failed and the job goes on: he trips on a bone, lurches, steadies himself on the spear,
    // glares at the bone, and stands to attention again.
    stumble: { loop: false, frames: [
      { vfx: bone(18, 33), legs: [{ rows: [33, 35], cols: [14, 20], dx: 1 }], ms: 140 },
      P(SP(5, 19, -100), { lean: 2, head: [2, 1], fx: [["bang", 13, -7]], vfx: [...bone(20, 33), ["puff", 18, 33, 1], EYES(SOUL, "side", 2)], ms: 120 }),
      P(SP(5, 19, -95), { lean: 1, head: [1, 1], vfx: [...bone(21, 33), EYES(SOUL, "side", 1)], ms: 220 }),
      P(FLUSH, SP(6, 18, -90), { head: [1, 2], vfx: [...bone(21, 33), EYES(GLARE, "side", 0, 0)], ms: 300 }),
      { blink: 1, vfx: bone(21, 33), ms: 140 }, { vfx: bone(21, 33), ms: 400 },
    ] },
    // Before he sleeps: a long stretch, the spear held across over his head, his wing half open; the
    // head droops into the ruff.
    yawn: { loop: false, frames: [
      { ms: 160 },
      P(SP(10, -1, 0), { head: [0, -1], lean: -1, blink: 1, vfx: [...wing(1)], ms: 600 }),
      P(SP(10, -2, 0), { head: [0, -1], lean: -1, blink: 1, vfx: [...wing(1), ["puff", 23, 6, 1]], ms: 300 }),
      { blink: 1, head: [1, 1], ms: 300 },
      { head: [1, 2], band: 1, blink: 1, vfx: [EYES(SOULD)], ms: 900 },
    ] },
    // The user stopped him: turned to you, "none shall pass": the spear brought across before him and
    // the shield up beside it; Old Bones' sockets go white.
    stopped: { loop: false, frames: [
      P(SPF(...STANDF, -90), { ms: 160 }),
      P(SPF(6, 15, -10), { vfx: [["puff", 2, 35, 1]], fx: [["bang", 13, -7]], ms: 220 }),
      P(SPF(7, 15, 0), { gear: [0, -1], vfx: [EYES(SOULW, "front", 0, -1)], glow: 1, ms: 400 }),
      P(SPF(7, 15, 0), { gear: [0, -1], head: [0, 1], vfx: [EYES(SOUL, "front", 0, -1)], ms: 500 }),
      P(SPF(...STANDF, -90), { ms: 700 }),
    ] },
    // Out of turns until the plan resets: he keeps vigil by a grave while its candle burns down, Old
    // Bones drumming its teeth.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(LAMP(31, k), {
      head: [1, k < 3 ? 0 : 1], blink: k === 5 ? 1 : 0, vfx: [...stele(28, 3), ...candle(30, k, k), ...(k % 2 ? [JAW()] : [])], ms: 420 })) },
    // The checks passed: turned to you, he thrusts the spear up and the souls go off over him like
    // green fireworks; Old Bones laughs.
    celebrate: { loop: false, frames: [
      P(SPF(...STANDF, -90), { ms: 120 }),
      P(SPF(4, 10, -90), { dy: -1, vfx: [EYES(SOUL, "front", 0, -1)], ms: 160 }),
      P(SPF(4, 8, -90), { head: [0, -1], blink: 1, vfx: [["burst", 4, -6, 5, SOUL], EYES(SOULW, "front"), JAW("front")], glow: 1, fx: [["note", 26, -5, SOUL]], ms: 200 }),
      P(SPF(4, 8, -90), { head: [0, -1], blink: 1, vfx: [["burst", 4, -6, 7, SOULD], ["burst", 24, -3, 4, SOUL], ["dots", SOULW, 12, -8, 18, -7, 30, -8], EYES(SOULW, "front")], glow: 1, fx: [["note", 29, -8, BONEM]], ms: 220 }),
      P(SPF(4, 10, -90), { vfx: [["burst", 24, -3, 6, SOULD], ["dots", SOUL, 14, -3, 28, -2, 9, -1], JAW("front")], fx: [["star", 15, -8, GREEN]], ms: 260 }),
      P(SPF(...STANDF, -90), { ms: 400 }),
    ] },
    // The checks failed: sirens. He stands at stiff attention, eyes front; Old Bones plays an ordinary
    // skull, sockets dead, and the condor whistles.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(DEAD, k ? { head: [0, -1], fx: k % 3 === 1 ? [["note", 22, -4, "#8a8494"]] : [] } : { head: [1, -1], fx: [["bang", 13, -8, SIREN]] },
      { vfx: [["dots", k % 2 ? SIREN : COP, 2, 2, 3, 2, 2, 3, 3, 3], ["dots", k % 2 ? COP : SIREN, 28, 2, 29, 2, 28, 3, 29, 3]], ms: 200 })) },
    // An answer about to run out of time: turned to you, he raps the spear on the ground while the
    // grave's candle gutters, Old Bones' sockets blinking fast.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => P(SPF(2, k % 2 ? 17 : 19, -90), {
      vfx: [...stele(27, 3), ...candle(29, k, 4), ...(k % 2 ? [] : [["puff", 2, 35, 1]]), EYES(k % 2 ? AMBER : EMBER, "front")], fx: [B(13, -8)], ms: 200 })) },
    // His night shift at work beside him: Pip, then the bat at the lantern, then the ghost.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };
}
