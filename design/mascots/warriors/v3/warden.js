// Era II. The Gravebell Warden's own clips, every one of them here. Who he is, in every clip: the
// griffon vulture, the great pale Gyps that gathers over the dead, as the shepherd of souls: grave and
// gentle, patient as an old herdsman, counting his flock and never leaving one behind. His weapon is a
// crook of ash wood with a soul lantern hung from it; his gift is the gathering: he sweeps the crook over
// the ground, the dead rise as pale lights and follow it into the lantern, and he carries them home. His
// shield is a Celtic cross with two candles on its ring; behind it he kneels and keeps the vigil. Under the
// wool he is still the great bird: his broad brown wings open behind him in the sun, in a threat, in the
// take-off and in joy. His crew keeps the flock with him: a ghost lamb, a barn owl on the cross and the
// spirit of an old sheepdog.
// Written straight in his 40 x 48 grid (no bigger()): every clip moves the body, each has its own reason.
{
  const NAME = "Gravebell Warden";
  const GHOST = "#8ef0e0", PALE = "#e8fffa", DEEP = "#2a6a5c", STONE = "#7e8a82", DARKGLASS = "#1c2a28";
  const RA = (dx, dy) => [{ rows: [18, 27], cols: [27, 31], chars: "fDYz", dx, dy }];
  const RS = (dx, dy) => [{ rows: [11, 17], cols: [25, 31], chars: "zYZW", dx, dy }, ...RA(dx, dy)];
  // The crook arm: the arm, and the hand with the crook in it (the gear), drawn together.
  const RH = (dx, dy) => SW(35 + dx, 30 + dy, -90);
  // The cross, its candles and the hand behind it.
  const SH = (dx, dy) => [{ rows: [4, 45], cols: [0, 12], chars: "ygGwFMum", dx, dy }, { rows: [24, 27], cols: [12, 13], chars: "n", dx, dy }];
  const LL = (dx, dy) => ({ rows: [38, 47], cols: [11, 18], chars: "IikYlK", dx, dy });
  const RL = (dx, dy) => ({ rows: [38, 47], cols: [19, 27], chars: "IikYlK", dx, dy });
  // The crook in a drawn hand: the drawn arm and the crook leave the drawing.
  const SW = (hx, hy, ang) => ({ drop: [{ chars: "xqQjnNVc", cols: [30, 39] }, { chars: "fDYz", rows: [18, 27], cols: [27, 31] }], draw: [["limb", 28, 18, hx, hy, 4, "griffon", "wool"], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "leather"]] });
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["moves", "legs", "drop", "draw", "vfx", "fx", "under"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // Kneeling: the body drops, the crook and the planted cross stay where they stand.
  const SINK = (by) => ({ sink: { by, keep: "xqQjnNVcygGwFMum", carry: 0, above: 32 } });
  // Where the lantern hangs when the crook is drawn at (hx, hy) turned to ang.
  const bellAt = (hx, hy, ang) => [Math.round(hx + 21 * Math.cos((ang * Math.PI) / 180)), Math.round(hy + 21 * Math.sin((ang * Math.PI) / 180))];
  // The lantern's ring of light (and, with r > 9, the far dotted ring of its call).
  const toll = (x, y, r) => ["ring", x, y, r, Math.max(2, Math.round(r * 0.7)), r > 6 ? GHOST : PALE, r > 9];
  // A soul as a small light: two dark eyes and a tail that flickers.
  const ghost = (x, y, k = 0) => pix(x, y, [".gg.", "gGGg", "GeGe", "gGGg", k % 2 ? ".g.g" : "g.g."], { g: GHOST, G: PALE, e: "#0e0c10" });
  // A risen soul, bigger than a wisp: a pale hooded light with two dark eyes and a tail that waves.
  const soul = (x, y, k = 0) => pix(x, y, ["..gg..", ".gGGg.", "gGeGeg", "gGGGGg", ".gGGg.", k % 2 ? "..g.g." : ".g.g.."], { g: GHOST, G: PALE, e: "#0e0c10" });
  const wisp = (x, y, k = 0) => ["dots", k % 2 ? PALE : GHOST, x, y, x + 1, y - 1, x, y - 2];
  // The candles on the cross's ring burning up tall (ghost-fire), from where the cross stands.
  const flare = (dx = 0, dy = 0, k = 0) => ["dots", k % 2 ? PALE : GHOST, 2 + dx, 3 + dy, 10 + dx, 3 + dy, 2 + dx + (k % 2), 2 + dy, 10 + dx - (k % 2), 2 + dy];
  const dim = (dx = 0, dy = 0) => ({ recolor: { F: DEEP }, vfx: [["dots", "#55545f", 2 + dx, 3 + dy, 10 + dx, 2 + dy]] });
  const GLOW = { e: PALE, F: PALE, q: "#b8fff4", V: "#ffffff" };
  // The lantern shuttered: the glass goes dark, the soul in it a shadow.
  const SHUT = { q: DARKGLASS, V: "#2e4440" };
  // The lantern's light thrown on him, from where it hangs.
  const LIT = (x, y, r = 12) => ({ lamp: { x, y, r, c: GHOST } });
  // The knots carved in the cross, lit one by one as he reads them.
  const names = (n) => ["dots", GHOST, ...[[3, 14], [4, 14], [6, 14], [8, 14], [3, 17], [5, 17], [6, 17], [9, 17], [3, 29], [4, 29], [7, 29], [8, 29]].slice(0, n * 4).flat()];
  // His wings, under the wool: broad and brown, the leading edge buff, the coverts paler than the long
  // dark primaries, ragged at the tips. Drawn under him, so the hood, the cross and the crook stay before them.
  const WINGC = { W: "#22180f", Y: "#3e2e20", y: "#8a6a48", v: "#c8b48a" };
  const wingRows = (w, h, root) => Array.from({ length: h }, (_, y) => {
    const r = y <= root ? Math.round((y / root) * (w - 1)) : Math.max(1, w - 1 - Math.round(((y - root) * (w - 1)) / (h - root)));
    return Array.from({ length: w }, (_, x) => {
      if (x > r) return ".";
      if (y >= h - 4 && (x + y) % 2) return ".";
      const d = r - x;
      if (y <= root && d === 0) return "v";
      if (y <= root + 1 && d <= 3) return d <= 1 ? "y" : (x + y) % 2 ? "y" : "Y";
      return x % 2 ? "Y" : "W";
    }).join("");
  });
  const flip = (rows) => rows.map((r) => [...r].reverse().join(""));
  // Front: both wings up and out behind him; open 2 spread to the full, 1 half open (mantled).
  const WF = (open) => {
    const rows = open > 1 ? wingRows(14, 30, 18) : wingRows(11, 24, 12);
    const y0 = open > 1 ? -8 : -1;
    return [...pix(open > 1 ? 0 : 3, y0, rows, WINGC), ...pix(26, y0, flip(rows), WINGC)];
  };
  // Front, one wing: the right, lifted (preening, a wave).
  const WR = (open) => pix(26, open > 1 ? -8 : -1, flip(open > 1 ? wingRows(14, 30, 18) : wingRows(11, 24, 12)), WINGC);
  // Profile: the near wing raised up and back over his back.
  const WS = (up) => pix(-2, up > 1 ? -9 : -3, up > 1 ? wingRows(16, 34, 20) : wingRows(13, 26, 13), WINGC);

  // In profile (side: 1), facing right: the cross before him three-quarters on, the crook in his far hand.
  const SNL = (dx, dy) => ({ rows: [38, 47], cols: [16, 24], chars: "iIkYlK", dx, dy });
  const SFL = (dx, dy) => ({ rows: [38, 47], cols: [8, 15], chars: "iIkYlK", dx, dy });
  // The cross, its candles, the fist on its grip and the forearm to it. Only move it while the crook is
  // drawn (SSW): its rim stands next to the crook's cells, and a moved rim would cover them.
  const SSH = (dx, dy) => [{ rows: [6, 46], cols: [24, 33], chars: "ygGwFnNMum", dx, dy }, { rows: [24, 26], cols: [15, 23], chars: "fYD", dx, dy }];
  // The crook in a drawn hand: the far arm swings it over, in front of the cross.
  const SSW = (hx, hy, ang) => ({ side: 1, drop: [{ chars: "xqQjnNVc", cols: [30, 39] }, { chars: "D", rows: [20, 23], cols: [22, 24] }], draw: [["limb", 21, 17, hx, hy, 4, "griffon", "wool"], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "leather"]] });
  const S = { side: 1 };
  const sflare = (dx = 0, dy = 0, k = 0) => ["dots", k % 2 ? PALE : GHOST, 28 + dx, 5 + dy, 31 + dx, 6 + dy, 27 + dx + (k % 2), 4 + dy, 31 + dx - (k % 2), 5 + dy];
  // His crew: a ghost lamb, a barn owl, the spirit of an old sheepdog.
  const lamb = (x, y, f = 0) => pix(x, y, [
    "g.......", "Ggg.ggg.", "GeGgGGGg", ".gGGGGGg", "..gGGGGg", f % 2 ? "..g..g.." : "...g..g.",
  ], { g: GHOST, G: PALE, e: "#0e0c10" });
  const owl = (x, y, f = 0) => pix(x, y, [".bbb.", "bWWWb", f % 5 === 3 ? "WbWbW" : "WkWkW", "bWoWb", ".bbb.", ".o.o."], { b: "#c89a5a", W: "#f4ead8", k: "#1a1410", o: "#8a6a40" });
  const dog = (x, y, f = 0) => pix(x, y, [
    "......gg..", ".....gGeGg", "g...gGGGgg", "gGGGGGGg..", ".GGGGGGg..", f % 2 ? ".g.g..g.g." : "..g.g.g.g.",
  ], { g: GHOST, G: PALE, e: "#0e0c10" });

  WEAPONS[NAME] = { name: "soul lantern", chars: "xqQjnNVc", cols: [30, 39], pivot: [35, 30], angle: -90 };

  ANIM[NAME] = {
    head: { chars: "zZYvsepPWhHoKV", rows: [0, 13], cols: [13, 24] }, eyes: { chars: "e", to: "s" }, glow: GLOW, top: [19, -1],
    gear: { chars: "xqQjnNVc", rows: [0, 47], cols: [30, 39] },
    // Lifts the crook a hand and looks into the lantern: the soul in it brightens.
    work: [{ ms: 240 }, { ...RH(0, -2), head: [1, 0], ms: 160 }, { recolor: { V: "#ffffff", q: "#b8fff4" }, vfx: [toll(35, 9, 2)], ms: 160 }, { ms: 300 }],
  };

  // The reaping, in profile: he swings the crook back over his hood and sweeps it low before him; the
  // hook catches the ground and the lantern flares; a line of light runs along the graves, and the dead
  // rise out of it as pale lights and are drawn into the lantern, one by one; then he lifts it high and
  // the lantern blazes with all of them in it, and rings out.
  const lamp = (hx, hy, ang) => bellAt(hx, hy, ang);
  const [L1x, L1y] = lamp(34, 28, 10), [L2x, L2y] = lamp(31, 22, -40);
  // The lantern's halo: a soft ring of light round it, brighter as it fills.
  const halo = (x, y, r) => ["ring", x, y, r, r, GHOST, true];
  const pull = (x, y, k) => ["trail", x, y, L1x, L1y, k % 2 ? PALE : GHOST];
  ACTIONS[NAME] = [
    { ...SSW(23, 15, -125), lean: -1, band: -1, moves: SSH(-1, 0), ms: 260 },
    { ...SSW(21, 13, -150), lean: -1, band: -2, legs: [SNL(1, -1)], moves: SSH(-1, -1), vfx: [sflare(-1, -1)], ms: 200 },
    { ...SSW(31, 24, -40), lean: 1, legs: [SNL(2, 0)], moves: SSH(1, 0), vfx: [["arc", 24, 16, 21, -150, -40, PALE, 2]], ms: 70 },
    { ...SSW(34, 28, 10), lean: 1, dy: 1, legs: [SNL(2, 0)], moves: SSH(1, 1), vfx: [["arc", 26, 20, 23, -40, 10, GHOST, 2], ["burst", L1x, L1y, 3, PALE], ["puff", L1x + 1, 46, 2]], recolor: GLOW, ms: 110 },
    { ...SSW(34, 28, 10), lean: 1, legs: [SNL(2, 0)], moves: SSH(1, 1), vfx: [toll(L1x, L1y, 4), ["trail", L1x, 47, L1x + 22, 47, GHOST], wisp(L1x + 6, 46), wisp(L1x + 13, 46, 1), wisp(L1x + 20, 46)], recolor: GLOW, ms: 130 },
    { ...SSW(34, 28, 10), lean: 1, legs: [SNL(2, 0)], moves: SSH(1, 1), vfx: [["trail", L1x, 47, L1x + 25, 47, PALE], ...soul(L1x + 5, 38), ...soul(L1x + 12, 39, 1), ...soul(L1x + 19, 40)], recolor: GLOW, ms: 150 },
    { ...SSW(34, 28, 10), legs: [SNL(2, 0)], moves: SSH(1, 1), vfx: [pull(L1x + 9, 34, 0), pull(L1x + 15, 36, 1), ...soul(L1x + 3, 31, 1), ...soul(L1x + 9, 33), ...soul(L1x + 15, 35, 1)], recolor: GLOW, ms: 140 },
    { ...SSW(34, 28, 10), legs: [SNL(2, 0)], moves: SSH(1, 1), vfx: [halo(L1x, L1y, 4), pull(L1x + 8, 30, 1), ...soul(L1x + 2, 26), ...soul(L1x + 7, 29, 1), ["burst", L1x, L1y, 2, GHOST]], recolor: GLOW, ms: 120 },
    { ...SSW(34, 28, 10), legs: [SNL(1, 0)], moves: SSH(1, 1), vfx: [halo(L1x, L1y, 5), ["burst", L1x, L1y, 4, PALE], wisp(L1x + 3, L1y - 2, 1)], recolor: GLOW, ms: 120 },
    { ...SSW(31, 22, -40), dy: -1, legs: [SNL(1, 0)], moves: SSH(0, 0), vfx: [halo(L2x, L2y, 3), ["burst", L2x, L2y, 5, PALE], toll(L2x, L2y, 6), sflare(0, 0, 1)], recolor: GLOW, ms: 150 },
    { ...SSW(31, 22, -40), legs: [SNL(1, 0)], vfx: [toll(L2x, L2y, 11), toll(L2x, L2y, 5), ["burst", L2x, L2y, 3, GHOST], wisp(L2x - 4, L2y - 6), wisp(L2x + 5, L2y - 7, 1)], recolor: GLOW, ms: 170 },
    { ...S, vfx: [toll(L2x, L2y, 14), wisp(L2x - 3, L2y - 12, 1), wisp(L2x + 6, L2y - 14)], ms: 200 },
    { ms: 380 },
  ];

  RUN[NAME] = { back: LL(0, 0), front: RL(0, 0), top: 32, dust: [12, 24] };

  // Done: the flock is home. He lifts the lantern high and opens its little door: the souls go out of it
  // one by one, up and free, and the last one stops before his hood and bows; he bows back.
  const UP = SW(35, 27, -90), [Ux, Uy] = bellAt(35, 27, -90);
  DONE[NAME] = [
    { ...RH(0, -3), ms: 200 },
    { ...UP, head: [0, -1], recolor: GLOW, ...LIT(Ux, Uy), vfx: [toll(Ux, Uy, 3)], ms: 220 },
    { ...UP, head: [0, -1], recolor: GLOW, ...LIT(Ux, Uy), vfx: [...soul(Ux - 3, Uy - 7), wisp(Ux + 2, Uy - 3, 1)], ms: 200 },
    { ...UP, head: [0, -1], recolor: GLOW, ...LIT(Ux, Uy), vfx: [...soul(Ux - 8, Uy - 11, 1), ...soul(Ux - 2, Uy - 7), flare(0, 0, 0)], ms: 200 },
    { ...UP, head: [0, -2], recolor: GLOW, vfx: [wisp(Ux - 12, Uy - 12), ...soul(Ux - 14, Uy - 12), ...soul(Ux - 7, Uy - 11, 1), ...soul(Ux - 2, Uy - 7), flare(0, 0, 1)], ms: 220 },
    { ...RH(0, -1), head: [0, -1], vfx: [wisp(Ux - 6, Uy - 12), wisp(Ux - 12, Uy - 13, 1), ...soul(17, -8, 1)], ms: 260 },
    { head: [0, 2], band: 1, vfx: [...soul(16, -8)], ms: 380 },
    { head: [0, 1], vfx: [...soul(17, -12, 1), flare(0, 0, 0)], ms: 260 }, { vfx: [wisp(19, -12, 1)], ms: 500 },
  ];

  // Idle: the soul in the lantern flutters against the glass; he taps it with a talon to settle it. A
  // candle on the cross gutters and he shelters it with his wing; then a look out over the flock.
  IDLE[NAME] = idleOf([
    { recolor: { V: "#ffffff" }, vfx: [["dots", PALE, 37, 7, 33, 11]], ms: 220 },
    { ...RH(0, -1), head: [1, 1], vfx: [["dots", PALE, 36, 8]], ms: 180 },
    { ...RH(0, -1), head: [1, 1], recolor: { V: GHOST }, vfx: [["dots", "#c8b48a", 33, 9]], ms: 200 },
    { moves: SH(2, -1), head: [-2, 1], lean: -1, ...dim(2, -1), under: pix(1, 2, wingRows(11, 24, 12), WINGC), ms: 360 },
    { moves: SH(2, -1), head: [-2, 1], lean: -1, under: pix(1, 2, wingRows(11, 24, 12), WINGC), vfx: [flare(2, -1, 1)], recolor: GLOW, ms: 300 },
    { head: [-1, 0], legs: [LL(-1, 0)], lean: -1, ms: 360 }, { head: [1, 0], legs: [RL(1, 0)], lean: 1, ms: 360 },
  ]);

  // Sleep: kneeling by his cross, the hood bowed into the fleece, the lantern turned low on the ground
  // beside him; the ghost lamb sleeps curled against his feet, and it dreams too.
  const LOW = SW(34, 33, -40), [Lw, Lh] = bellAt(34, 33, -40);
  SLEEP[NAME] = [
    { ...LOW, ...SINK(3), head: [0, 2], blink: 1, ...dim(), recolor: { F: DEEP, q: "#3a8a7c" }, fx: [["zs", 22, -2, GHOST]], vfx: [...lamb(13, 42, 0)], ms: 1400 },
    { ...LOW, ...SINK(4), head: [0, 3], blink: 1, ...dim(), recolor: { F: DEEP, q: "#3a8a7c" }, fx: [["zs", 22, -1, GHOST], ["z", 25, -5, GHOST]], vfx: [...lamb(13, 43, 0), ["dots", PALE, 15, 39]], ms: 1400 },
    { ...LOW, ...SINK(3), head: [0, 2], blink: 1, ...dim(), recolor: { F: DEEP, q: "#5ec8b4" }, fx: [["zs", 22, -2, GHOST]], vfx: [...lamb(13, 42, 0), toll(Lw, Lh, 2)], ms: 1200 },
    { ...LOW, ...SINK(4), head: [0, 3], blink: 1, ...dim(), recolor: { F: DEEP, q: "#3a8a7c" }, vfx: [...lamb(13, 43, 0)], ms: 900 },
  ];

  // Approval: a lost soul waits at the gate for your word. He holds the lantern out to it, its door open,
  // and the soul hangs at the glass, waiting; so does he.
  const BH = ["bang", 17, -8];
  const OUT = SW(36, 28, -60), [Ox, Oy] = bellAt(36, 28, -60);
  APPROVAL[NAME] = [
    { dy: -1, fx: [BH], ms: 110 },
    { ...OUT, fx: [BH], ...LIT(Ox, Oy), vfx: [...soul(Ox + 4, Oy - 2)], recolor: GLOW, ms: 260 },
    { ...OUT, fx: [BH], vfx: [...soul(Ox + 4, Oy - 3, 1)], ms: 220 },
    { ...OUT, fx: [BH], ...LIT(Ox, Oy), vfx: [...soul(Ox + 4, Oy - 2)], recolor: GLOW, ms: 260 },
    { ...OUT, head: [1, 1], blink: 1, fx: [BH], vfx: [...soul(Ox + 4, Oy - 1, 1)], ms: 140 }, { ...OUT, fx: [BH], vfx: [...soul(Ox + 4, Oy - 2)], ms: 360 },
  ];

  // Search, in profile: the lantern held out low ahead, its light going over the ground; the crook's foot
  // prods a tussock, then a look back; a lost lamb peeps out where something is.
  const BEAM = (side) => ["dots", GHOST, ...[0, 1, 2, 3].flatMap((i) => [19 + side * (6 + 3 * i), 40 + i * 2])];
  const LOOK = bellAt(35, 24, -20);
  SEARCH[NAME] = [
    { ...SSW(35, 24, -20), head: [1, 2], lean: 1, legs: [SNL(1, 0)], ...LIT(LOOK[0], LOOK[1], 14), vfx: [BEAM(1)], recolor: GLOW, ms: 300 },
    { ...SSW(36, 25, -15), head: [2, 3], lean: 1, legs: [SNL(2, -1)], ...LIT(LOOK[0] + 1, LOOK[1] + 1, 14), vfx: [BEAM(1), ["puff", 46, 46, 1]], ms: 240 },
    { ...SSW(33, 23, -35), head: [-1, 1], lean: -1, legs: [SFL(-1, 0)], moves: SSH(-1, 0), vfx: [BEAM(-1)], recolor: GLOW, ms: 300 },
    { ...SSW(35, 24, -20), head: [2, 2], lean: 1, legs: [SNL(1, 0)], ...LIT(LOOK[0], LOOK[1], 14), recolor: GLOW, vfx: [BEAM(1), ...lamb(33, 41, 0)], ms: 280 },
    { ...S, head: [-1, 1], blink: 1, vfx: [...lamb(33, 41, 1)], ms: 140 }, { ...S, vfx: [...lamb(33, 40, 0)], ms: 320 },
  ];

  // Fail: he sweeps the crook and the hook catches his own cross: the lantern swings into it, the glass
  // goes dark, the souls fly out of it every way, and he is down on his knees behind the cross, dizzy.
  FAIL[NAME] = [
    { ...SW(32, 22, -115), lean: -1, ms: 200 },
    { ...SW(30, 26, -160), lean: -1, moves: SH(1, 0), vfx: [["burst", 12, 18, 3, PALE]], fx: [["bang", 22, -6]], ms: 110 },
    { ...SW(30, 26, -160), lean: -1, moves: SH(1, 0), recolor: SHUT, vfx: [...ghost(2, 6), ...ghost(18, 2, 1), ...ghost(-4, 16)], ms: 140 },
    { ...SINK(5), head: [1, 4], lean: -1, ...dim(), recolor: { ...SHUT, F: DEEP }, vfx: [["puff", 14, 46, 2], ["puff", 26, 46, 2], ...ghost(-2, -6, 1), ...ghost(26, -8)], ms: 220 },
    ...SHAKE({ ...SINK(5), head: [1, 4], ...dim(), recolor: { ...SHUT, F: DEEP }, fx: [["dizzy", 15, 3, GHOST]] }, 4, 90),
    ...DOWN(15, 3, { ...SINK(5), head: [0, 4], ...dim(), recolor: { ...SHUT, F: DEEP } }),
  ];

  // Hello: the lantern raised high, and the soul in it waves from behind the glass; a wing lifts too;
  // then a bow over the cross's ring.
  const [Hx, Hy] = bellAt(34, 16, -90);
  HELLO[NAME] = [
    { ...SW(34, 22, -90), ms: 160 },
    { ...SW(34, 16, -90), head: [0, -1], under: WR(1), ...LIT(Hx, Hy), vfx: [toll(Hx, Hy, 4), ["dots", "#ffffff", Hx - 1, Hy - 2, Hx + 1, Hy - 3]], recolor: GLOW, ms: 300 },
    { ...SW(34, 16, -90), head: [0, -1], under: WR(1), vfx: [["dots", "#ffffff", Hx + 1, Hy - 2, Hx - 1, Hy - 3]], recolor: GLOW, ms: 260 },
    { ...SW(34, 22, -90), vfx: [toll(34, 1, 6)], ms: 160 },
    { ...SINK(2), head: [-1, 3], band: 1, moves: SH(0, 0), ms: 460 },
    { head: [0, 1], blink: 1, ms: 140 }, { ms: 500 },
  ];

  UNIQUE[NAME] = {
    // Thinking: he counts the flock. Leaning on the crook, head tilted, he ticks them off on a talon:
    // one soul after another goes round the lantern and back in.
    think: { loop: true, frames: [0, 1, 2, 3].map((k) => ({
      head: [1, -1], ...(k % 2 ? RH(0, -1) : {}),
      vfx: [...ghost(...[[38, 2], [39, 11], [30, 13], [29, 3]][k], k), ["dots", PALE, 30 - k, 30]], ms: 340,
    })).concat([{ head: [1, 0], blink: 1, ms: 140 }]) },
    // Reading: the knots carved in his cross, the lantern brought close so its light falls on them; he
    // follows each with his head, and they light under it.
    read: { loop: true, frames: [1, 2, 3].map((n) => ({ ...SW(30, 28, -125), moves: SH(1, -1), head: [-2, 2], lean: -1, ...LIT(18, 11, 14), vfx: [names(n)], ms: 520 }))
      .concat([{ ...SW(30, 28, -125), moves: SH(1, -1), head: [-2, 3], lean: -1, blink: 1, vfx: [names(3)], ms: 260 }]) },
    // Asking: he tips the lantern toward you, and the soul in it presses to the glass with the question;
    // he cocks his hood one way, then the other.
    question: { loop: true, frames: [
      { ...SW(36, 28, -70), head: [2, 0], fx: [["ask", 17, -8, GHOST]], recolor: { V: "#ffffff" }, ms: 380 },
      { ...SW(36, 28, -65), head: [2, 1], fx: [["ask", 17, -8, GHOST]], vfx: [...ghost(...bellAt(36, 28, -65).map((v, i) => v + (i ? -2 : 3)))], ms: 300 },
      { ...SW(36, 28, -65), head: [2, 1], blink: 1, fx: [["ask", 17, -8, PALE]], ms: 240 },
      { ...SW(34, 28, -100), head: [-2, 0], lean: -1, legs: [LL(0, -1)], fx: [["ask", 17, -8, GHOST]], ms: 420 },
      { ...SW(35, 28, -85), head: [0, 1], fx: [["ask", 17, -8, PALE]], recolor: GLOW, ms: 320 },
    ] },
    // Listening: he sets the crook's hook to the ground and bends his ear to the staff; down it come the
    // small voices of the dead, rings running up the wood.
    listen: { loop: true, frames: [
      { ...SW(30, 30, 100), head: [2, 3], band: 1, lean: 1, vfx: [["ring", 32, 47, 5, 2, DEEP, true]], ms: 300 },
      { ...SW(30, 30, 100), head: [2, 3], band: 1, lean: 1, vfx: [["ring", 32, 42, 3, 2, GHOST, true]], ms: 260 },
      { ...SW(30, 30, 100), head: [3, 3], band: 1, lean: 1, legs: [RL(0, -1)], vfx: [["ring", 31, 36, 2, 1, PALE, false], wisp(30, 33)], ms: 300 },
      { ...SW(30, 30, 100), head: [3, 3], band: 1, blink: 1, ms: 140 }, { head: [1, 2], ms: 320 },
    ] },
    // Speaking: the shepherd's call. Each line a word of light out of the hood, and each one calls a soul
    // up out of the ground to his feet; the crook knocks the ground at each line's end.
    speak: { loop: true, frames: [
      { ...RH(0, -2), fx: [["talk", 24, -7, GHOST]], recolor: GLOW, vfx: [["dots", GHOST, 25, 7, 27, 6], wisp(4, 44)], ms: 200 },
      { ...RH(0, -1), head: [0, 1], fx: [["talk", 24, -7, GHOST]], vfx: [["dots", PALE, 28, 5, 30, 4], ...ghost(2, 40, 1)], ms: 180 },
      { dy: 1, head: [0, 1], fx: [["talk", 24, -7, PALE]], vfx: [["puff", 35, 46, 1], toll(35, 9, 3), ...ghost(2, 36)], ms: 160 },
      { ...RH(0, -2), head: [1, 0], recolor: GLOW, fx: [["talk", 24, -7, GHOST]], vfx: [["dots", GHOST, 25, 7, 28, 5, 30, 6], ...ghost(2, 33, 1), ...ghost(-4, 40)], ms: 220 },
      { head: [1, 0], blink: 1, vfx: [...ghost(2, 31, 0), ...ghost(-4, 37, 1)], ms: 140 },
      { dy: 1, vfx: [["puff", 35, 46, 1], toll(35, 9, 5), ...ghost(-3, 34)], ms: 200 }, { ms: 260 },
    ] },
    // Dancing: a shepherd's jig: a hop to each side on his talons, the crook swung as a partner, the
    // lantern swinging the light round, the ghost lamb hopping in a ring about him.
    dance: { loop: true, frames: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const side = k < 4 ? -1 : 1, beat = k % 4, ang = -90 + side * (beat === 1 ? 20 : beat === 2 ? 32 : beat === 3 ? 12 : 0);
      const a = (k / 8) * Math.PI * 2, lx = Math.round(18 + Math.cos(a) * 22), ly = Math.round(40 + Math.sin(a) * 3);
      const [bx, by] = bellAt(34, 28, ang);
      return { ...SW(34, 28, ang), lean: beat ? side : 0, dy: beat === 1 ? -2 : beat === 0 ? 1 : 0, ...(beat === 0 ? SINK(1) : {}),
        legs: beat === 1 ? [side < 0 ? LL(0, -3) : RL(0, -3)] : [], moves: SH(side, -1), head: [side, beat === 2 ? -1 : 0], ...LIT(bx, by, 10),
        vfx: [...lamb(lx, ly - (k % 2 ? 2 : 0), k), flare(side, -1, k), ...(beat === 2 ? [toll(bx, by, 3)] : []), ...(beat === 0 ? [["puff", side < 0 ? 13 : 24, 46, 1]] : [])],
        fx: beat === 2 ? [["note", side < 0 ? 6 : 30, -6, k < 4 ? GHOST : PALE]] : [], ms: beat === 2 ? 240 : 170 };
    }) },
    // Swallowing: a heel of shepherd's bread from his pouch; he tips his head back and gulps it down,
    // the ruff bobbing, and brushes the crumbs off the fleece.
    swallow: { loop: false, frames: [
      { head: [0, 1], band: 1, vfx: [["dots", "#c89a5a", 22, 30, 23, 30, 22, 31]], ms: 240 },
      { head: [0, 0], vfx: [["dots", "#c89a5a", 19, 13, 20, 13, 20, 12]], ms: 200 },
      { head: [0, -2], band: -1, vfx: [["dots", "#c89a5a", 19, 10]], ms: 220 },
      { head: [0, -1], band: -1, moves: RS(0, -1), ms: 160 },
      { head: [0, 0], vfx: [["dots", "#c89a5a", 17, 16, 22, 18]], ms: 160 }, { blink: 1, ms: 140 }, { ms: 400 },
    ] },
    // Preening: the great bird under the wool: he lifts his right wing and runs his beak along the long
    // feathers, one by one, then gives it a shake and folds it back.
    preen: { loop: false, frames: [
      { under: WR(1), head: [2, 1], ms: 240 },
      { under: WR(1), head: [3, 2], lean: 1, vfx: [["dots", "#c8b48a", 27, 4]], ms: 200 },
      { under: WR(1), head: [3, 3], lean: 1, vfx: [["dots", "#c8b48a", 28, 9]], ms: 200 },
      { under: WR(2), head: [2, 1], ms: 160 },
      { under: WR(2), dx: 1, ms: 90 }, { under: WR(1), dx: -1, vfx: [["dots", "#8a6a48", 38, 4, 40, 9, 37, 14]], ms: 90 }, { dx: 1, ms: 90 },
      { blink: 1, ms: 140 }, { ms: 400 },
    ] },
    // Startled: he jumps, the wings half open, the cross snapped up before him, the lantern swinging wild.
    startle: { loop: false, frames: [
      { dy: -4, under: WF(1), moves: SH(2, -4), legs: [LL(-1, 0), RL(1, 0)], fx: [["bang", 17, -8]], ...SW(37, 28, -60), recolor: GLOW, ms: 120 },
      { dy: -2, under: WF(1), moves: SH(2, -3), fx: [["bang", 17, -8]], ...SW(34, 28, -115), ms: 100 },
      { ...SINK(2), moves: SH(2, -2), legs: [LL(-1, 0), RL(1, 0)], fx: [["bang", 17, -8]], ...SW(36, 29, -75), vfx: [["puff", 13, 46, 2], ["puff", 25, 46, 2]], ms: 260 },
      { ...SINK(2), moves: SH(2, -2), head: [-2, 1], ms: 220 }, { ...SINK(1), moves: SH(1, -1), head: [1, 0], blink: 1, ms: 220 }, { ms: 400 },
    ] },
    // Sun: as the griffon does after a cold night, he spreads his wings wide to the morning and turns his
    // face up to it; the lantern pales in the daylight, and the souls about him fade like mist.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ under: WF(2), head: [0, -2], band: k % 2 ? 0 : -1, blink: k > 1 ? 1 : 0,
      recolor: { e: k > 1 ? "#2a4a40" : "#4a8a74", F: k > 1 ? DEEP : GHOST, q: "#3a8a7c" },
      vfx: [...pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" }), ["dots", "#fff6d0", 15 + k * 2, 1, 16 + k * 2, 2],
        ...(k < 3 ? [wisp(40 - k, 30 - k * 4, k)] : [])], ms: 900 })) },
    // Threat, in profile: the wing raised high over his back, a crouch behind the cross, the crook drawn
    // back with the lantern blazing; the candles go up in ghost-fire and the dead gather at his feet.
    threat: { loop: true, frames: [
      { ...SSW(24, 15, -115), ...SINK(2), under: WS(2), moves: SSH(1, 0), legs: [SNL(1, 0), SFL(-1, 0)], recolor: GLOW, vfx: [sflare(1, 2, 0), wisp(4, 46), wisp(38, 46, 1)], ms: 340 },
      { ...SSW(24, 14, -115), ...SINK(2), under: WS(2), dx: 1, moves: SSH(1, 0), legs: [SNL(1, 0), SFL(-1, 0)], recolor: GLOW, fx: [["vein", 24, -7, GHOST]], vfx: [sflare(1, 2, 1), ...soul(38, 40, 1)], ms: 140 },
      { ...SSW(24, 15, -115), ...SINK(3), under: WS(2), dy: 1, moves: SSH(1, 0), legs: [SNL(1, 0), SFL(-1, 0)], recolor: GLOW, vfx: [sflare(1, 3, 0), ["puff", 30, 46, 2], ...soul(40, 38)], ms: 240 },
    ] },
    // Gaping: a long yawn, the beak wide in the hood, and the cold breath of the churchyard going up.
    gape: { loop: true, frames: [
      { head: [0, -1], band: -1, ms: 260 },
      { head: [0, -2], band: -2, ...RH(0, -2), recolor: { p: "#1a1410", e: PALE }, vfx: [["dots", "#c8d8e0", 18, -1, 20, -3, 21, -5, 17, -4]], ms: 520 },
      { head: [0, -2], band: -2, ...RH(0, -2), blink: 1, recolor: { p: "#1a1410" }, vfx: [["dots", "#a8b8c0", 19, -6, 18, -8]], ms: 360 },
      { moves: RS(0, -2), ms: 120 }, { ...SINK(1), ms: 120 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Editing, in profile: he keeps the count of the flock in tally marks cut on the cross with the iron
    // foot of his crook, four strokes and a fifth across; stone chips off it and each stroke lights.
    edit: { loop: true, frames: [
      { ...SSW(24, 18, -125), head: [1, 2], lean: 1, ms: 240 },
      { ...SSW(23, 19, -128), head: [1, 2], lean: 1, vfx: [["dots", STONE, 34, 30, 36, 28, 35, 33], ["dots", GHOST, 27, 27, 27, 28, 27, 29]], ms: 110 },
      { ...SSW(24, 18, -125), head: [1, 2], lean: 1, vfx: [["dots", GHOST, 27, 27, 27, 28, 27, 29, 29, 27, 29, 28, 29, 29]], ms: 220 },
      { ...SSW(23, 19, -128), head: [1, 2], lean: 1, vfx: [["dots", STONE, 35, 31, 37, 29, 34, 27], ["dots", GHOST, 27, 27, 27, 28, 27, 29, 29, 27, 29, 28, 29, 29, 31, 27, 31, 28, 31, 29]], ms: 110 },
      { ...S, head: [1, 1], blink: 1, vfx: [["dots", GHOST, 27, 27, 27, 28, 27, 29, 29, 27, 29, 28, 29, 29, 31, 27, 31, 28, 31, 29, 26, 29, 28, 28, 30, 28, 32, 27]], ms: 340 },
    ] },
    // Running, in profile: the crook carried before him at the slope, the lantern swinging, the mantle
    // streaming behind, the long strides of a herdsman after a stray.
    run: { loop: true, frames: [
      { ...SSW(32, 24, -40), lean: 1, dy: -1, legs: [SNL(3, -3), SFL(-2, 0)], moves: SSH(1, -1), vfx: [["trail", -4, 18, 0, 18, "#434a5a"], ["trail", -3, 32, 1, 32, "#434a5a"], toll(...bellAt(32, 24, -40), 2)], ms: 110 },
      { ...SSW(32, 25, -50), lean: 1, legs: [SNL(1, -1)], moves: SSH(1, 0), vfx: [["puff", 12, 46, 1]], ms: 90 },
      { ...SSW(32, 24, -60), lean: 1, dy: -1, legs: [SFL(4, -3), SNL(-2, 0)], moves: SSH(1, -1), vfx: [["trail", -4, 20, 0, 20, "#434a5a"], ["trail", -3, 34, 1, 34, "#434a5a"]], ms: 110 },
      { ...SSW(32, 25, -50), lean: 1, legs: [SFL(2, -1)], moves: SSH(1, 0), vfx: [["puff", 19, 46, 1]], ms: 90 },
    ] },
    // Flying (the take-off, before he turns into his bird), in profile: he crouches, the great wing goes
    // up over his back and beats down, and he is off the ground, the lantern swinging under him.
    fly: { loop: true, frames: [
      { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], ms: 220 },
      { ...S, ...SINK(3), head: [0, 1], under: WS(2), ms: 160 },
      { ...S, ...SINK(1), under: WS(1), vfx: [["puff", 8, 46, 3], ["puff", 26, 46, 3]], ms: 120 },
      { ...S, dy: -4, under: WS(2), moves: SSH(0, 2), legs: [SNL(-1, -2), SFL(1, -2)], vfx: [["trail", 2, 44, 24, 44, "#55545f"]], ms: 110 },
      { ...S, dy: -8, under: WS(1), moves: SSH(0, 3), legs: [SNL(-1, -4), SFL(1, -4)], recolor: GLOW, vfx: [wisp(15, 47)], ms: 220 },
    ], land: [
      { ...S, dy: -4, under: WS(2), moves: SSH(0, 2), legs: [SNL(1, 0), SFL(-1, 0)], ms: 80 },
      { ...S, dy: 1, ...SINK(3), under: WS(1), legs: [SNL(1, 0), SFL(-1, 0)], vfx: [["ring", 18, 46, 14, 3, GHOST, false], ["puff", 8, 46, 3], ["puff", 30, 46, 3]], recolor: GLOW, ms: 130 },
      { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], vfx: [["ring", 18, 46, 20, 4, DEEP, true], wisp(4, 44), wisp(32, 44, 1)], ms: 180 },
      { ...S, ...SINK(1), vfx: [wisp(5, 40, 1), wisp(31, 40)], ms: 220 }, { ms: 600 },
    ] },
  };
  // The clips the island gained last, his own as well.
  const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff", GREEN = "#7ad86a";
  const mound = (x, w) => ["dots", "#4a3a30", ...Array.from({ length: w }, (_, i) => [x + i, 47, ...(i && i < w - 1 ? [x + i, 46] : [])]).flat()];
  // His crew with the flock: the ghost lamb at his feet, the barn owl on a gravestone, the old sheepdog.
  const stone = (x) => pix(x, 38, [".sss.", "sSSSs", "sSSSs", "sSSSs", "sSSSs"], { s: STONE, S: "#a8b2a8" });
  const crewClip = (n) => ({ loop: true, cw: Math.round(AW * 4 / 3), frames: Array.from({ length: 8 }, (_, f) => ({
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0, ...(f === 6 ? RH(0, -1) : {}),
    vfx: [...lamb(42 + (f % 4 === 2 ? 1 : 0), f % 4 === 1 ? 40 : 41, f), ...(f % 4 === 1 ? [wisp(44, 38, f)] : []),
      ...(n >= 2 ? [...stone(54), ...owl(54, 32 + (f % 4 === 2 ? -1 : 0), f)] : []),
      ...(n === 3 ? dog(64 + [0, 1, 2, 1][f % 4], 41, f) : []),
      ...(f === 6 ? [toll(35, 9, 3)] : [])],
    fx: n >= 2 && f === 6 ? [["note", 48, 32, GHOST]] : [], ms: 260 })) });

  Object.assign(UNIQUE[NAME], {
    // Context nearly full: the lantern is crammed, a soul more each beat pressing at the glass and round
    // it, the light too bright, and he sags on the crook under the weight of them.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => ({ ...SINK(n), head: [0, n > 1 ? 1 : 0], recolor: n > 1 ? GLOW : {},
      vfx: [...[[38, 2], [29, 4], [38, 13], [29, 14]].slice(0, n + 1).flatMap(([x, y], i) => ghost(x, y, n + i)), ...(n > 1 ? [toll(35, 9, n + 1)] : [])], ms: n === 3 ? 520 : 380 })) },
    // A tool failed and the job goes on: the crook's hook snags on a grave mound, the lantern swings
    // and clanks, he steadies on the crook and bows to the grave, sorry.
    stumble: { loop: false, frames: [
      { legs: [RL(1, -1)], vfx: [mound(20, 7)], ms: 140 },
      { lean: 2, dx: 1, head: [2, 1], legs: [RL(2, 0)], ...SW(36, 31, -70), vfx: [mound(20, 7), toll(...bellAt(36, 31, -70), 3)], fx: [["bang", 17, -8]], ms: 140 },
      { lean: 1, head: [1, 2], ...SW(35, 31, -100), vfx: [mound(20, 7)], ms: 220 },
      { head: [-1, 3], ...SINK(1), vfx: [mound(20, 7)], ms: 360 }, { head: [-1, 2], blink: 1, vfx: [mound(20, 7)], ms: 160 }, { ms: 400 },
    ] },
    // Before he sleeps: he turns the lantern down, the candles burn low one at a time, his hood nods.
    yawn: { loop: false, frames: [
      { head: [0, -1], band: -1, moves: RS(0, -1), vfx: [flare()], ms: 400 },
      { ...RH(0, -1), head: [1, 1], recolor: { q: "#3a8a7c" }, ...dim(), vfx: [["dots", "#55545f", 2, 3], ["dots", GHOST, 10, 3]], ms: 400 },
      { head: [0, 2], blink: 1, recolor: { q: "#3a8a7c", F: DEEP }, vfx: [wisp(10, 1)], ms: 500 },
      { head: [0, 3], band: 1, blink: 1, recolor: { q: "#2a5a50", F: DEEP }, ms: 900 },
    ] },
    // The user stopped him: he shuts the lantern's little door, the light goes out of it; he lowers the
    // crook to the ground and lays it still; the candles go out and his hood bows.
    stopped: { loop: false, frames: [
      { ...RH(0, -2), recolor: { V: "#ffffff" }, ms: 200 },
      { ...SW(35, 31, -70), head: [1, 1], recolor: SHUT, vfx: [["dots", "#55545f", 42, 12, 43, 11]], ms: 200 },
      { ...SW(34, 33, -40), head: [1, 2], ...dim(), recolor: { ...SHUT, F: DEEP }, ms: 700 },
      { ...SW(34, 33, -40), head: [1, 2], ...dim(), recolor: { ...SHUT, F: DEEP }, blink: 1, ms: 160 },
      { ...SW(34, 33, -40), head: [1, 3], ...dim(), recolor: { ...SHUT, F: DEEP }, ms: 700 },
    ] },
    // Out of turns until the plan resets: he keeps the vigil, kneeling by the cross, the lantern set
    // down low; the ghost lamb sits by him and waits as well.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...SINK(3), ...LOW, head: [-1, 2], blink: k === 4 ? 1 : 0,
      vfx: [flare(0, Math.min(3, k >> 1), k), ...lamb(4 + (k === 2 ? 1 : 0), 41, k), ...(k % 3 === 2 ? [wisp(Lw, Lh - 4, k)] : [])], ms: 440 })) },
    // The checks passed: wings spread wide, the lantern thrown up high, its door open, and the whole
    // flock bursts out of it in a ring of light round him.
    celebrate: { loop: false, frames: [0, 1, 2, 3, 4].map((k) => {
      const [cx, cy] = bellAt(34 + (k % 2) * 2, 18 - (k % 2) * 2, -90 + (k % 2 ? 15 : -10));
      return { ...SW(34 + (k % 2) * 2, 18 - (k % 2) * 2, -90 + (k % 2 ? 15 : -10)), under: WF(k ? 2 : 1), head: [0, -1], recolor: GLOW, glow: 1,
        vfx: [toll(cx, cy, 3 + k * 2), flare(0, 0, k), ...[0, 1, 2].flatMap((i) => { const a = (k * 0.9 + i * 2.1); return soul(Math.round(16 + Math.cos(a) * 20), Math.round(16 + Math.sin(a) * 12), k + i); })],
        fx: k === 2 ? [["star", 20, -10, GREEN], ["note", 30, -8, GHOST]] : [], ms: 220 };
    }).concat([{ ms: 400 }]) },
    // The checks failed: sirens. He shutters the lantern, kneels and pulls the cross before him, the
    // candles pinched out: one more stone in the churchyard, and a lamb that peeps round it.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...SINK(6), head: [0, 3], blink: 1, moves: SH(13, 0), recolor: { F: DEEP, ...SHUT },
      vfx: [["dots", "#55545f", 15, 3, 23, 2], ...(k === 3 ? lamb(28, 41, k) : []), ["dots", k % 2 ? SIREN : COP, 0, -6, 1, -6, 0, -5, 1, -5], ["dots", k % 2 ? COP : SIREN, 38, -8, 39, -8, 38, -7, 39, -7]],
      fx: k ? [] : [["bang", 20, -8, SIREN]], ms: 200 })) },
    // An answer about to run out of time: the lantern swung fast, the light gone amber, a talon tapping
    // the stones and the lamb running round his feet.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ ...SW(35 + (k % 2) * 2, 30, -90 + (k % 2 ? 14 : -14)), legs: k % 2 ? [LL(0, -2)] : [],
      recolor: { F: AMBER, e: AMBER, q: AMBER }, vfx: [["dots", AMBER, 2, 3, 10, 3], ...lamb([2, 12, 22, 12][k], 41, k)], fx: [B(17, -8)], ms: 160 })) },
    // His crew with the flock: the ghost lamb, then the owl, then the old sheepdog.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
    // Planning: he counts out the fold: ghost sheep come over the stile in rows, one by one, and the last
    // one gets the lantern's mark.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => ({
      head: [1, 2], vfx: [...[[35, 41], [27, 42], [19, 41], [11, 42]].slice(0, n).flatMap(([x, y], i) => lamb(x, y, i)), ...(k === 4 ? [["dots", GHOST, 13, 39, 14, 38], ["burst", 14, 38, 2, PALE]] : [])],
      recolor: k === 4 ? { e: PALE, q: "#b8fff4" } : {}, glow: k === 4 ? 1 : 0, ms: k === 3 ? 400 : 260,
    })) },
    // A helper: he whistles, and the old sheepdog's spirit runs out from behind the cross to do the errand.
    subagent: { loop: true, frames: [
      { head: [1, 0], fx: [["note", 26, -6, GHOST]], ms: 200 },
      { vfx: dog(14, 41, 0), ms: 160 },
      { vfx: dog(24, 40, 1), ms: 160 },
      { vfx: dog(33, 41, 0), ms: 160 },
      { vfx: [wisp(41, 44, 1), wisp(38, 42)], ms: 180 },
      { head: [1, -1], ms: 300 },
    ] },
    // The web: he lifts the lantern as a beacon and swings it; out across the dark a far light answers.
    web: { loop: true, frames: [
      { ...RH(0, -4), ms: 120 },
      { ...SW(33, 26, -100), vfx: [["ring", ...bellAt(33, 26, -100), 4, 3, GHOST, true]], recolor: GLOW, ms: 160 },
      { ...SW(37, 26, -80), vfx: [["ring", ...bellAt(37, 26, -80), 7, 5, GHOST, true]], recolor: GLOW, ms: 160 },
      { ...RH(0, -4), vfx: [["trail", 38, 4, 42, -4, DEEP]], ms: 200 },
      { head: [1, 0], vfx: [["burst", 42, -5, 2, PALE]], ms: 200 },
      { head: [1, 0], recolor: GLOW, vfx: [["burst", 42, -5, 1, GHOST], ["trail", 41, -3, 37, 5, GHOST]], ms: 300 },
      { ms: 200 },
    ] },
  });
}

