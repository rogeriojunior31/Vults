// Era II. The Gravebell Warden's own clips, every one of them here. Who he is, in every clip: the
// griffon vulture, the great pale Gyps that waits over the dead, as the keeper of a grave-church: grave,
// gentle, courteous to the dead and patient with the living, never hurried but by the bell. His weapon
// is a bell on an iron crook; his gift is the toll: the dead hear it, rise as pale lights and go where it
// sends them. His shield is a tomb slab with two candles on it; the candles burn with his mood, go out
// when he is told to stop, and behind the slab he is only one more gravestone. His crew keeps the
// churchyard with him: a ghost pup that will not leave him, a toad on a grave, a bat in the yew.
// Written straight in his 40 x 48 grid (no bigger()): every clip moves the body, each has its own reason.
{
  const NAME = "Gravebell Warden";
  const GHOST = "#8ef0e0", PALE = "#e8fffa", DEEP = "#2a6a5c", BRONZE = "#c8a65a", STONE = "#8a8a94";
  const RA = (dx, dy) => [{ rows: [18, 27], cols: [27, 31], chars: "fDYz", dx, dy }];
  const RS = (dx, dy) => [{ rows: [11, 17], cols: [25, 31], chars: "zYZW", dx, dy }, ...RA(dx, dy)];
  // The bell arm: the arm, and the hand with the bell staff in it (the gear), moved together.
  // Drawn, not moved: the crook already reaches the grid's top rows, so a moved one would lose it.
  const RH = (dx, dy) => SW(35 + dx, 30 + dy, -90);
  // The tomb shield, its candles and the hand behind it.
  const SH = (dx, dy) => [{ rows: [4, 45], cols: [0, 12], chars: "ygGwFM", dx, dy }, { rows: [24, 27], cols: [12, 13], chars: "n", dx, dy }];
  const LL = (dx, dy) => ({ rows: [38, 47], cols: [11, 18], chars: "IikY", dx, dy });
  const RL = (dx, dy) => ({ rows: [38, 47], cols: [19, 27], chars: "IikY", dx, dy });
  // The bell staff in a drawn hand: the drawn arm and the staff leave the drawing.
  const SW = (hx, hy, ang) => ({ drop: [{ chars: "xqQjnN", cols: [30, 39] }, { chars: "fDYz", rows: [18, 27], cols: [27, 31] }], draw: [["limb", 28, 18, hx, hy, 4, "griffon", "bronze"], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "leather"]] });
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["moves", "legs", "drop", "draw", "vfx", "fx"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // Kneeling: the body drops, the staff and the planted shield stay where they stand.
  const SINK = (by) => ({ sink: { by, keep: "xqQjnNygGwFM", carry: 0, above: 32 } });
  // Where the bell hangs when the staff is drawn at (hx, hy) turned to ang.
  const bellAt = (hx, hy, ang) => [Math.round(hx + 21 * Math.cos((ang * Math.PI) / 180)), Math.round(hy + 21 * Math.sin((ang * Math.PI) / 180))];
  const toll = (x, y, r) => ["ring", x, y, r, Math.max(2, Math.round(r * 0.7)), r > 6 ? GHOST : PALE, r > 9];
  // A soul: a pale light with two dark eyes and a tail that flickers.
  const ghost = (x, y, k = 0) => pix(x, y, [".gg.", "gGGg", "GeGe", "gGGg", k % 2 ? ".g.g" : "g.g."], { g: GHOST, G: PALE, e: "#0e0c10" });
  const wisp = (x, y, k = 0) => ["dots", k % 2 ? PALE : GHOST, x, y, x + 1, y - 1, x, y - 2];
  // The candles on the shield burning up tall (ghost-fire), from where the shield stands.
  const flare = (dx = 0, dy = 0, k = 0) => ["dots", k % 2 ? PALE : GHOST, 2 + dx, 3 + dy, 10 + dx, 3 + dy, 2 + dx + (k % 2), 2 + dy, 10 + dx - (k % 2), 2 + dy];
  const dim = (dx = 0, dy = 0) => ({ recolor: { F: DEEP }, vfx: [["dots", "#55545f", 2 + dx, 3 + dy, 10 + dx, 2 + dy]] });
  const GLOW = { e: PALE, F: PALE };
  // The names carved in the slab, lit one by one as he reads them.
  const names = (n) => ["dots", GHOST, ...[[3, 14], [4, 14], [6, 14], [8, 14], [3, 17], [5, 17], [6, 17], [9, 17], [3, 29], [4, 29], [7, 29], [8, 29]].slice(0, n * 4).flat()];

  // In profile (side: 1), facing right: the slab before him three-quarters on, the staff in his far hand.
  const SNL = (dx, dy) => ({ rows: [38, 47], cols: [16, 24], chars: "iIkY", dx, dy });
  const SFL = (dx, dy) => ({ rows: [38, 47], cols: [8, 15], chars: "iIkY", dx, dy });
  // The slab, its candles, the fist on its grip and the forearm to it. Only move it while the staff is
  // drawn (SSW): its rim stands next to the staff's cells, and a moved rim would cover them.
  const SSH = (dx, dy) => [{ rows: [6, 46], cols: [24, 33], chars: "ygGwFnNM", dx, dy }, { rows: [24, 26], cols: [15, 23], chars: "fYD", dx, dy }];
  // The staff in a drawn hand: the far arm swings it over, in front of the slab.
  const SSW = (hx, hy, ang) => ({ side: 1, drop: [{ chars: "xqQjnN", cols: [30, 39] }, { chars: "D", rows: [20, 23], cols: [22, 24] }], draw: [["limb", 21, 17, hx, hy, 4, "griffon", "bronze"], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "leather"]] });
  const S = { side: 1 };
  const sflare = (dx = 0, dy = 0, k = 0) => ["dots", k % 2 ? PALE : GHOST, 28 + dx, 5 + dy, 31 + dx, 6 + dy, 27 + dx + (k % 2), 4 + dy, 31 + dx - (k % 2), 5 + dy];

  WEAPONS[NAME] = { name: "bell staff", chars: "xqQjnN", cols: [30, 39], pivot: [35, 30], angle: -90 };

  ANIM[NAME] = {
    head: { chars: "zZYvsepPW", rows: [0, 13], cols: [13, 24] }, eyes: { chars: "e", to: "s" }, glow: GLOW, top: [19, -1],
    gear: { chars: "xqQjnN", rows: [0, 47], cols: [30, 39] },
    // Lifts the staff a hand and lets it down: the bell speaks once, softly.
    work: [{ ms: 240 }, { ...RH(0, -2), ms: 160 }, { vfx: [toll(35, 9, 3)], ms: 140 }, { ms: 300 }],
  };

  // The toll, in profile: the bell up over his helm, swung down hard before him; it rings, the sound goes
  // out in rings, and where it passes the dead rise out of the ground as pale lights, up and away.
  const [B1x, B1y] = bellAt(34, 25, -25);
  ACTIONS[NAME] = [
    { ...SSW(25, 17, -110), lean: -1, band: -1, moves: SSH(-1, 0), ms: 260 },
    { ...SSW(23, 14, -130), lean: -1, band: -2, legs: [SNL(1, -1)], moves: SSH(-1, -1), vfx: [sflare(-1, -1)], ms: 200 },
    { ...SSW(32, 21, -55), lean: 1, legs: [SNL(2, 0)], moves: SSH(1, 0), vfx: [["arc", 24, 16, 21, -130, -55, PALE, 2]], ms: 70 },
    { ...SSW(34, 25, -25), lean: 1, dy: 1, legs: [SNL(2, 0)], moves: SSH(1, 1), vfx: [toll(B1x, B1y, 3), ["burst", B1x, B1y, 3, PALE]], recolor: GLOW, ms: 120 },
    { ...SSW(34, 25, -25), lean: 1, legs: [SNL(2, 0)], moves: SSH(1, 1), vfx: [toll(B1x, B1y, 7), toll(B1x, B1y, 3), wisp(50, 46), wisp(62, 46, 1)], recolor: GLOW, ms: 120 },
    { ...SSW(34, 25, -25), legs: [SNL(2, 0)], moves: SSH(1, 1), vfx: [toll(B1x, B1y, 11), toll(B1x, B1y, 6), ...ghost(48, 40), ...ghost(60, 42, 1), wisp(70, 46)], recolor: GLOW, ms: 140 },
    { ...S, legs: [SNL(1, 0)], vfx: [toll(B1x, B1y, 14), ...ghost(49, 32, 1), ...ghost(61, 34), ...ghost(70, 38, 1), sflare(0, 0, 1)], recolor: GLOW, ms: 160 },
    { ...S, vfx: [...ghost(50, 22), ...ghost(62, 25, 1), ...ghost(71, 28), wisp(55, 40, 1), wisp(66, 42)], ms: 180 },
    { ...S, vfx: [...ghost(51, 10, 1), ...ghost(63, 14), ...ghost(72, 17, 1)], ms: 200 },
    { ...S, vfx: [wisp(52, 4), wisp(64, 7, 1), wisp(73, 10)], ms: 220 },
    { ms: 380 },
  ];

  RUN[NAME] = { back: LL(0, 0), front: RL(0, 0), top: 32, dust: [12, 24] };

  // Done: the rite is finished; he plants the staff, rings it three slow times, the candles burn up tall
  // and one soul stops before him, bows and goes.
  DONE[NAME] = [
    { ...RH(0, -3), ms: 200 }, { dy: 1, vfx: [["puff", 35, 46, 2], toll(35, 9, 3)], ms: 260 },
    { ...RH(0, -3), head: [0, -1], ms: 200 }, { dy: 1, vfx: [toll(35, 9, 5), flare(0, 0, 0)], recolor: GLOW, ms: 260 },
    { ...RH(0, -3), head: [0, -1], ms: 200 }, { dy: 1, vfx: [toll(35, 9, 8), flare(0, 0, 1), ...ghost(18, -6)], recolor: GLOW, ms: 320 },
    { head: [0, 2], band: 1, vfx: [...ghost(18, -5, 1)], ms: 360 },
    { head: [0, 1], vfx: [...ghost(19, -9), flare(0, 0, 0)], ms: 260 }, { vfx: [wisp(20, -8, 1)], ms: 500 },
  ];

  // Idle: a candle gutters; he leans in, the shield up close, and breathes the ghost-light back into it;
  // then a look along the row of graves, left, right.
  IDLE[NAME] = idleOf([
    { moves: SH(2, -2), head: [-2, 1], lean: -1, ...dim(2, -2), ms: 380 },
    { moves: SH(2, -2), head: [-2, 1], lean: -1, ...dim(2, -2), vfx: [["dots", GHOST, 12, 6, 9, 5]], ms: 160 },
    { moves: SH(2, -2), head: [-2, 1], lean: -1, vfx: [flare(2, -2, 1)], recolor: GLOW, ms: 260 },
    { moves: SH(1, -1), head: [-1, 0], ms: 200 },
    { head: [-1, 0], legs: [LL(-1, 0)], lean: -1, ms: 360 }, { head: [1, 0], legs: [RL(1, 0)], lean: 1, ms: 360 },
  ]);

  // Sleep: kneeling behind his slab, the helm bowed into the ruff, the candles burned low; a moth of
  // ghost-light goes round the bell, which hums.
  const MOTH = (x, y) => ["dots", PALE, x, y, x + 2, y, x + 1, y + 1];
  SLEEP[NAME] = [
    { ...SINK(3), head: [0, 2], blink: 1, ...dim(), fx: [["zs", 22, -2, GHOST]], vfx: [MOTH(30, 2)], ms: 1400 },
    { ...SINK(4), head: [0, 3], blink: 1, ...dim(), fx: [["zs", 22, -1, GHOST], ["z", 25, -5, GHOST]], vfx: [MOTH(39, 6)], ms: 1400 },
    { ...SINK(3), head: [0, 2], blink: 1, ...dim(), fx: [["zs", 22, -2, GHOST]], vfx: [MOTH(33, 13), toll(35, 9, 2)], ms: 1200 },
    { ...SINK(4), head: [0, 3], blink: 1, ...dim(), vfx: [MOTH(28, 6)], ms: 900 },
  ];

  // Approval: a soul waits at the gate for your word; the bell swings slowly in his still hand, the
  // ghost-eyes bright, a pale light standing at his side.
  const BH = ["bang", 17, -8];
  APPROVAL[NAME] = [
    { dy: -1, fx: [BH], ms: 110 },
    { ...SW(35, 30, -80), fx: [BH], vfx: [...ghost(-6, 26)], recolor: GLOW, ms: 260 },
    { ...SW(35, 30, -90), fx: [BH], vfx: [...ghost(-6, 25, 1)], ms: 220 },
    { ...SW(35, 30, -100), fx: [BH], vfx: [...ghost(-6, 26)], recolor: GLOW, ms: 260 },
    { ...SW(35, 30, -90), fx: [BH], vfx: [...ghost(-6, 27, 1)], ms: 220 },
    { head: [0, 1], blink: 1, fx: [BH], vfx: [...ghost(-6, 26)], ms: 140 }, { fx: [BH], vfx: [...ghost(-6, 26, 1)], ms: 360 },
  ];

  // Search, in profile: the bell held out ahead like a lamp, his slit's light sweeping the ground before
  // him, then a look back over his shoulder; the dead answer with a light where something is.
  const BEAM = (side) => ["dots", GHOST, ...[0, 1, 2, 3].flatMap((i) => [19 + side * (5 + 3 * i), 7 + i])];
  const LAMP = bellAt(35, 21, -50);
  SEARCH[NAME] = [
    { ...SSW(35, 21, -50), head: [1, 1], lean: 1, legs: [SNL(1, 0)], vfx: [BEAM(1)], recolor: GLOW, ms: 280 },
    { ...SSW(36, 22, -50), head: [2, 2], lean: 1, legs: [SNL(2, -1)], vfx: [BEAM(1), toll(LAMP[0] + 1, LAMP[1] + 1, 3)], ms: 240 },
    { ...SSW(33, 22, -60), head: [-1, 1], lean: -1, legs: [SFL(-1, 0)], moves: SSH(-1, 0), vfx: [BEAM(-1)], recolor: GLOW, ms: 300 },
    { ...SSW(33, 22, -60), head: [-2, 2], lean: -1, moves: SSH(-1, 0), vfx: [BEAM(-1), wisp(-4, 44)], ms: 260 },
    { ...S, head: [-1, 1], blink: 1, vfx: [wisp(-4, 41, 1)], ms: 140 }, { ...S, vfx: [wisp(-3, 38)], ms: 300 },
  ];

  // Fail: he tolls, the sound hits his own slab and comes back at him: thrown back, down on his knees
  // behind the shield, dizzy, the candles out.
  FAIL[NAME] = [
    { ...SW(32, 22, -115), lean: -1, ms: 200 },
    { ...SW(36, 24, -40), lean: 1, vfx: [toll(...bellAt(36, 24, -40), 4)], ms: 100 },
    { ...SW(36, 24, -40), lean: -1, moves: SH(1, 0), vfx: [toll(6, 24, 8), ["burst", 12, 20, 3, PALE]], fx: [["bang", 22, -6]], ms: 120 },
    { ...SINK(5), head: [1, 4], lean: -1, ...dim(), vfx: [["puff", 14, 46, 2], ["puff", 26, 46, 2]], ms: 220 },
    ...SHAKE({ ...SINK(5), head: [1, 4], ...dim(), fx: [["dizzy", 15, 3, GHOST]] }, 4, 90),
    ...DOWN(15, 3, { ...SINK(5), head: [0, 4], ...dim() }),
  ];

  // Hello: the bell raised high once, a single clear note, then a bow over the shield's rim.
  HELLO[NAME] = [
    { ...SW(34, 22, -90), ms: 160 },
    { ...SW(34, 16, -90), head: [0, -1], vfx: [toll(34, -5, 4)], recolor: GLOW, ms: 300 },
    { ...SW(34, 22, -90), vfx: [toll(34, 1, 7)], ms: 160 },
    { ...SINK(2), head: [-1, 3], band: 1, moves: SH(0, 0), ms: 460 },
    { head: [0, 1], blink: 1, ms: 140 }, { ms: 500 },
  ];

  UNIQUE[NAME] = {
    // Thinking: a wisp goes slowly round his helm while he stands, head tilted, tapping the bell.
    think: { loop: true, frames: [0, 1, 2, 3].map((k) => ({
      head: [1, -1], ...(k % 2 ? RH(0, -1) : {}),
      vfx: [wisp(...[[12, 2], [19, -4], [27, 1], [20, 8]][k], k), ...(k === 3 ? [toll(35, 9, 2)] : [])], ms: 320,
    })).concat([{ head: [1, 0], blink: 1, ms: 140 }]) },
    // Reading: the names on his slab, his head bent to it, each lit in turn by the light of his slit.
    read: { loop: true, frames: [1, 2, 3].map((n) => ({ moves: SH(1, -1), head: [-2, 2], lean: -1, vfx: [names(n), BEAM(-1)], ms: 520 }))
      .concat([{ moves: SH(1, -1), head: [-2, 3], lean: -1, blink: 1, vfx: [names(3)], ms: 260 }]) },
    // Asking: he tips the bell toward you as if to ask the dead; a soul rises to his helm and whispers,
    // he cocks his head one way, then the other, and waits on your answer with the bell held out.
    question: { loop: true, frames: [
      { ...SW(36, 28, -70), head: [2, 0], fx: [["ask", 17, -8, GHOST]], vfx: [toll(...bellAt(36, 28, -70), 2)], ms: 380 },
      { ...SW(36, 28, -65), head: [2, 1], fx: [["ask", 17, -8, GHOST]], vfx: [...ghost(27, 6, 0)], ms: 300 },
      { ...SW(36, 28, -65), head: [2, 1], blink: 1, fx: [["ask", 17, -8, PALE]], vfx: [...ghost(25, 4, 1), wisp(23, 5)], ms: 240 },
      { ...SW(34, 28, -100), head: [-2, 0], lean: -1, legs: [LL(0, -1)], fx: [["ask", 17, -8, GHOST]], vfx: [wisp(26, 2, 1)], ms: 420 },
      { ...SW(35, 28, -85), head: [0, 1], fx: [["ask", 17, -8, PALE]], vfx: [toll(...bellAt(35, 28, -85), 3)], ms: 320 },
    ] },
    // Listening: he bends to the ground; under it, small rings come up toward him, the dead talking.
    listen: { loop: true, frames: [
      { head: [-1, 3], band: 1, lean: -1, vfx: [["ring", 4, 47, 6, 2, DEEP, true]], ms: 300 },
      { head: [-1, 3], band: 1, lean: -1, vfx: [["ring", 4, 46, 4, 2, GHOST, true]], ms: 260 },
      { head: [-2, 3], band: 1, lean: -1, legs: [LL(0, -1)], vfx: [["ring", 4, 45, 2, 1, PALE, false], wisp(4, 42)], ms: 300 },
      { head: [-2, 3], band: 1, blink: 1, ms: 140 }, { head: [-1, 2], ms: 320 },
    ] },
    // Speaking: a liturgy. Each line is one toll and one word of light out of his slit; the souls at his
    // feet rise with the words, the staff knocks the ground at each line's end.
    speak: { loop: true, frames: [
      { ...RH(0, -2), fx: [["talk", 24, -7, GHOST]], recolor: GLOW, vfx: [["dots", GHOST, 25, 7, 27, 6], toll(35, 7, 2), wisp(4, 44)], ms: 200 },
      { ...RH(0, -1), head: [0, 1], fx: [["talk", 24, -7, GHOST]], vfx: [["dots", PALE, 28, 5, 30, 4], wisp(4, 41, 1)], ms: 180 },
      { dy: 1, head: [0, 1], fx: [["talk", 24, -7, PALE]], vfx: [["puff", 35, 46, 1], toll(35, 9, 4), wisp(5, 38)], ms: 160 },
      { ...RH(0, -2), head: [1, 0], recolor: GLOW, fx: [["talk", 24, -7, GHOST]], vfx: [["dots", GHOST, 25, 7, 28, 5, 30, 6], ...ghost(2, 34, 1)], ms: 220 },
      { head: [1, 0], blink: 1, vfx: [...ghost(2, 32, 0)], ms: 140 },
      { dy: 1, vfx: [["puff", 35, 46, 1], toll(35, 9, 6), wisp(3, 30, 1)], ms: 200 }, { ms: 260 },
    ] },
    // Dancing: a churchyard procession: a slow step to each side, the bell swinging the beat and ringing
    // at each end of its swing, the slab rocking, the candles flickering, and two souls circling him.
    dance: { loop: true, frames: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const side = k < 4 ? -1 : 1, beat = k % 4, ang = -90 + side * (beat === 1 ? 15 : beat === 2 ? 25 : beat === 3 ? 10 : 0);
      const a = (k / 8) * Math.PI * 2, gx = (i) => Math.round(20 + Math.cos(a + i * Math.PI) * 19), gy = (i) => Math.round(30 + Math.sin(a + i * Math.PI) * 6);
      return { ...SW(34, 28, ang), lean: beat ? side : 0, dy: beat === 0 ? 1 : 0, ...(beat === 0 ? SINK(1) : {}),
        legs: beat === 1 ? [side < 0 ? LL(0, -3) : RL(0, -3)] : [], moves: SH(side, beat === 2 ? -2 : -1), head: [side, beat === 2 ? -1 : 0],
        vfx: [...ghost(gx(0), gy(0), k), ...ghost(gx(1), gy(1), k + 1), flare(side, beat === 2 ? -2 : -1, k), ...(beat === 2 ? [toll(...bellAt(34, 28, ang), 3)] : []), ...(beat === 0 ? [["puff", side < 0 ? 13 : 24, 46, 1]] : [])],
        fx: beat === 2 ? [["note", side < 0 ? 6 : 30, -6, k < 4 ? GHOST : PALE]] : [], ms: beat === 2 ? 240 : 170 };
    }) },
    // Swallowing: a stray soul drifts in; he tips the helm, draws it into the slit, the eyes flare.
    swallow: { loop: false, frames: [
      { head: [1, 0], vfx: [...ghost(30, -6)], ms: 260 },
      { head: [1, -1], vfx: [...ghost(25, -2, 1)], ms: 200 },
      { head: [1, -2], band: -1, vfx: [wisp(22, 3), wisp(24, 4, 1)], ms: 180 },
      { head: [0, -2], band: -1, recolor: GLOW, vfx: [["burst", 19, 4, 2, PALE]], ms: 200 },
      { recolor: GLOW, moves: RS(0, -1), ms: 260 }, { blink: 1, ms: 140 }, { ms: 400 },
    ] },
    // Preening: he rubs the green off his bell helm with the slab's edge, then shakes his head.
    preen: { loop: false, frames: [
      { moves: SH(3, -6), head: [-1, 0], ms: 240 },
      { moves: SH(4, -7), head: [-1, 1], vfx: [["dots", "#6aa890", 13, 4, 12, 7]], ms: 180 },
      { moves: SH(3, -6), head: [0, 1], vfx: [["dots", BRONZE, 15, 6, 14, 3]], ms: 180 },
      { moves: SH(4, -7), head: [-1, 1], vfx: [["dots", "#6aa890", 12, 5]], ms: 180 },
      { head: [-1, 0], dx: -1, ms: 90 }, { head: [1, 0], dx: 1, ms: 90 }, { head: [-1, 0], dx: -1, ms: 90 },
      { blink: 1, ms: 140 }, { ms: 400 },
    ] },
    // Startled: he jumps, the slab snapped up before him, the bell clanging by itself in the jolt.
    startle: { loop: false, frames: [
      { dy: -4, moves: SH(2, -4), legs: [LL(-1, 0), RL(1, 0)], fx: [["bang", 17, -8]], vfx: [toll(35, 9, 4)], recolor: GLOW, ms: 120 },
      { dy: -2, moves: SH(2, -3), fx: [["bang", 17, -8]], vfx: [toll(35, 9, 7)], ms: 100 },
      { ...SINK(2), moves: SH(2, -2), legs: [LL(-1, 0), RL(1, 0)], fx: [["bang", 17, -8]], vfx: [["puff", 13, 46, 2], ["puff", 25, 46, 2]], ms: 260 },
      { ...SINK(2), moves: SH(2, -2), head: [-2, 1], ms: 220 }, { ...SINK(1), moves: SH(1, -1), head: [1, 0], blink: 1, ms: 220 }, { ms: 400 },
    ] },
    // Sun: the slab set down beside him, the helm turned up to the warmth; a glint runs across the bronze,
    // the ghost-light in his slit dims to nothing, and the souls about him fade away like morning mist.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ lean: 1, head: [1, -2], band: k % 2 ? 0 : -1, moves: SH(0, 1), blink: k > 1 ? 1 : 0,
      recolor: { e: k > 1 ? "#2a4a40" : "#4a8a74", F: k > 1 ? DEEP : GHOST },
      vfx: [...pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" }), ["dots", "#fff6d0", 15 + k * 2, 1, 16 + k * 2, 2],
        ["dots", "#f2d98a", 2, 0 + k, 5, 1 + k, 8, 2 + k], ...(k < 3 ? [wisp(30 + k, 30 - k * 4, k)] : [])], ms: 900 })) },
    // Threat, in profile: the slab forward, a crouch behind it, the bell high and back; the candles go
    // up in ghost-fire and the dead gather at his feet.
    threat: { loop: true, frames: [
      { ...SSW(24, 15, -115), ...SINK(2), moves: SSH(1, 0), legs: [SNL(1, 0), SFL(-1, 0)], recolor: GLOW, vfx: [sflare(1, 2, 0), wisp(4, 46), wisp(38, 46, 1)], ms: 340 },
      { ...SSW(24, 14, -115), ...SINK(2), dx: 1, moves: SSH(1, 0), legs: [SNL(1, 0), SFL(-1, 0)], recolor: GLOW, fx: [["vein", 24, -7, GHOST]], vfx: [sflare(1, 2, 1), wisp(5, 44, 1), wisp(39, 44)], ms: 140 },
      { ...SSW(24, 15, -115), ...SINK(3), dy: 1, moves: SSH(1, 0), legs: [SNL(1, 0), SFL(-1, 0)], recolor: GLOW, vfx: [sflare(1, 3, 0), ["puff", 30, 46, 2], ...ghost(38, 38)], ms: 240 },
    ] },
    // Gaping: a long yawn, the helm thrown back and the light streaming up out of the slit.
    gape: { loop: true, frames: [
      { head: [0, -1], band: -1, ms: 260 },
      { head: [0, -2], band: -2, ...RH(0, -2), recolor: GLOW, vfx: [["dots", GHOST, 18, -1, 20, -3, 21, -5, 17, -4]], ms: 520 },
      { head: [0, -2], band: -2, ...RH(0, -2), blink: 1, vfx: [["dots", PALE, 19, -6, 18, -8]], ms: 360 },
      { moves: RS(0, -2), ms: 120 }, { ...SINK(1), ms: 120 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Editing, in profile: he cuts a new name into the slab's face with the staff's iron foot, the bell
    // up behind him; stone chips off it and the name lights up letter by letter.
    edit: { loop: true, frames: [
      { ...SSW(24, 18, -125), head: [1, 2], lean: 1, ms: 240 },
      { ...SSW(23, 19, -128), head: [1, 2], lean: 1, vfx: [["dots", STONE, 34, 30, 36, 28, 35, 33], ["dots", GHOST, 28, 28]], ms: 110 },
      { ...SSW(24, 18, -125), head: [1, 2], lean: 1, vfx: [["dots", GHOST, 28, 28, 29, 28]], ms: 220 },
      { ...SSW(23, 19, -128), head: [1, 2], lean: 1, vfx: [["dots", STONE, 35, 31, 37, 29, 34, 27], ["dots", GHOST, 28, 28, 29, 28, 30, 28]], ms: 110 },
      { ...S, head: [1, 1], blink: 1, vfx: [["dots", GHOST, 29, 28, 30, 28, 31, 28]], ms: 320 },
    ] },
    // Running, in profile: the slab before him like a ram, the staff carried at the slope, heavy steps.
    run: { loop: true, frames: [
      { ...SSW(32, 24, -60), lean: 1, dy: -1, legs: [SNL(3, -3), SFL(-2, 0)], moves: SSH(1, -1), vfx: [["trail", -4, 18, 0, 18, "#55545f"], ["trail", -3, 32, 1, 32, "#55545f"]], ms: 110 },
      { ...SSW(32, 25, -60), lean: 1, legs: [SNL(1, -1)], moves: SSH(1, 0), vfx: [["puff", 12, 46, 1]], ms: 90 },
      { ...SSW(32, 24, -60), lean: 1, dy: -1, legs: [SFL(4, -3), SNL(-2, 0)], moves: SSH(1, -1), vfx: [["trail", -4, 20, 0, 20, "#55545f"], ["trail", -3, 34, 1, 34, "#55545f"]], ms: 110 },
      { ...SSW(32, 25, -60), lean: 1, legs: [SFL(2, -1)], moves: SSH(1, 0), vfx: [["puff", 19, 46, 1]], ms: 90 },
    ] },
    // Flying (the take-off, before he turns into his bird), in profile: he kneels and tolls once; the dead
    // come up under him and lift him, the slab hanging, the knees up. He comes down on the slab's edge.
    fly: { loop: true, frames: [
      { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], ms: 220 },
      { ...S, ...SINK(3), head: [0, 1], vfx: [toll(35, 6, 4)], recolor: GLOW, ms: 160 },
      { ...S, ...SINK(3), vfx: [toll(35, 9, 9), ...ghost(8, 40), ...ghost(22, 42, 1)], recolor: GLOW, ms: 120 },
      { ...S, dy: -4, moves: SSH(0, 2), legs: [SNL(-1, -2), SFL(1, -2)], vfx: [...ghost(8, 44, 1), ...ghost(22, 45)], ms: 110 },
      { ...S, dy: -8, moves: SSH(0, 3), legs: [SNL(-1, -4), SFL(1, -4)], recolor: GLOW, vfx: [...ghost(6, 46), ...ghost(24, 46, 1), wisp(15, 47)], ms: 220 },
    ], land: [
      { ...S, dy: -4, moves: SSH(0, 2), legs: [SNL(1, 0), SFL(-1, 0)], ms: 80 },
      { ...S, dy: 1, ...SINK(3), legs: [SNL(1, 0), SFL(-1, 0)], vfx: [["ring", 18, 46, 14, 3, GHOST, false], ["puff", 8, 46, 3], ["puff", 30, 46, 3], toll(35, 9, 5)], recolor: GLOW, ms: 130 },
      { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], vfx: [["ring", 18, 46, 20, 4, DEEP, true], wisp(4, 44), wisp(32, 44, 1)], ms: 180 },
      { ...S, ...SINK(1), vfx: [wisp(5, 40, 1), wisp(31, 40)], ms: 220 }, { ms: 600 },
    ] },
  };
  // The clips the island gained last, his own as well.
  const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff", GREEN = "#7ad86a";
  const mound = (x, w) => ["dots", "#4a3a30", ...Array.from({ length: w }, (_, i) => [x + i, 47, ...(i && i < w - 1 ? [x + i, 46] : [])]).flat()];
  // His crew in the churchyard: a ghost pup that will not leave him, a toad on a grave, a bat in the yew.
  const pup = (x, f) => pix(x, f % 4 === 1 ? 39 : 40, [
    "g....g..", "Gg..gG..", ".GGGGg..", ".GeGeG..", ".gGGGg.g", "..gGGGGg", "..gGGGg.", f % 2 ? "..g.g.g." : "...g.g.g",
  ], { g: GHOST, G: PALE, e: "#0e0c10" });
  const toad = (x, f) => [...pix(x, 41, ["sssssss", "sSSSSSs"], { s: STONE, S: "#a4a4ae" }), ...pix(x + 1, f % 4 === 2 ? 37 : 38, [".e.e.", "tTTTt", "tTtTt"], { t: "#4a6a3a", T: "#6a8a4a", e: "#d8c070" }), ["dots", "#4a3a30", x, 43, x + 6, 43]];
  const bat = (x, y, f) => pix(x, y + (f % 2), f % 2 ? ["b.....b", "bb.k.bb", ".bkkkb.", "...k..."] : ["...k...", "bbkkkbb", "b..k..b"], { b: "#6a5a7a", k: "#3a2a44" });
  const crewClip = (n) => ({ loop: true, cw: Math.round(AW * 4 / 3), frames: Array.from({ length: 8 }, (_, f) => ({
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0, ...(f === 6 ? RH(0, -1) : {}),
    vfx: [...pup(42 + (f % 4 === 2 ? 1 : 0), f), ...(f % 4 === 1 ? [wisp(46, 37, f)] : []),
      ...(n >= 2 ? toad(54, f) : []),
      ...(n === 3 ? bat(64 + [0, 2, 4, 2][f % 4], 26 + [0, -2, 0, 2][f % 4], f) : []),
      ...(f === 6 ? [toll(35, 9, 3)] : [])],
    fx: n >= 2 && f === 6 ? [["note", 48, 32, GHOST]] : [], ms: 260 })) });

  Object.assign(UNIQUE[NAME], {
    // Context nearly full: the dead crowd round him wanting to be heard, one more soul each beat, and he
    // bows under them; the candles flare with the press.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => ({ ...SINK(n), head: [0, n > 1 ? 1 : 0],
      vfx: [...[[14, -4], [26, -2], [12, 22], [27, 30]].slice(0, n + 1).flatMap(([x, y], i) => ghost(x, y, n + i)), ...(n > 1 ? [flare(0, 0, n)] : [])], ms: n === 3 ? 520 : 380 })) },
    // A tool failed and the job goes on: his boot catches a grave's edge, the bell clangs by itself, he
    // steadies on the staff and bows to the grave, sorry.
    stumble: { loop: false, frames: [
      { legs: [RL(1, -1)], vfx: [mound(20, 7)], ms: 140 },
      { lean: 2, dx: 1, head: [2, 1], legs: [RL(2, 0)], ...SW(36, 31, -80), vfx: [mound(20, 7), toll(39, 10, 3)], fx: [["bang", 17, -8]], ms: 140 },
      { lean: 1, head: [1, 2], ...RH(0, 1), vfx: [mound(20, 7), toll(37, 9, 6)], ms: 220 },
      { head: [-1, 3], ...SINK(1), vfx: [mound(20, 7)], ms: 360 }, { head: [-1, 2], blink: 1, vfx: [mound(20, 7)], ms: 160 }, { ms: 400 },
    ] },
    // Before he sleeps: the candles burn down one at a time, his helm nods, and a last wisp goes out.
    yawn: { loop: false, frames: [
      { head: [0, -1], band: -1, moves: RS(0, -1), vfx: [flare()], ms: 400 },
      { head: [0, 1], ...dim(), vfx: [["dots", "#55545f", 2, 3], ["dots", GHOST, 10, 3]], ms: 400 },
      { head: [0, 2], blink: 1, ...dim(), vfx: [wisp(10, 1)], ms: 500 },
      { head: [0, 3], band: 1, blink: 1, ...dim(), ms: 900 },
    ] },
    // The user stopped him: one last toll, then the bell is lowered to the ground and laid still; the
    // candles go out, his helm bows, and nothing rings.
    stopped: { loop: false, frames: [
      { ...RH(0, -2), vfx: [toll(35, 7, 4)], ms: 200 },
      { ...SW(35, 31, -70), head: [1, 1], vfx: [toll(42, 12, 2)], ms: 200 },
      { ...SW(34, 33, -40), head: [1, 2], ...dim(), ms: 700 },
      { ...SW(34, 33, -40), head: [1, 2], ...dim(), blink: 1, ms: 160 },
      { ...SW(34, 33, -40), head: [1, 3], ...dim(), ms: 700 },
    ] },
    // Out of turns until the plan resets: he keeps the vigil, kneeling by the slab; the candles burn
    // lower, a soul sits by him and waits as well.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...SINK(3), head: [-1, 2], blink: k === 4 ? 1 : 0,
      vfx: [flare(0, Math.min(3, k >> 1), k), ...ghost(34, 38 - (k % 2), k), ...(k % 3 === 2 ? [wisp(20, -2, k)] : [])], ms: 440 })) },
    // The checks passed: he rings the bell high, three times, and the souls rise round him and dance in
    // a ring, lit.
    celebrate: { loop: false, frames: [0, 1, 2, 3, 4].map((k) => ({ ...SW(34 + (k % 2) * 3, 20 - (k % 2) * 2, -90 + (k % 2 ? 25 : -15)), head: [0, -1], recolor: GLOW, glow: 1,
      vfx: [toll(36 + (k % 2) * 6, -1, 3 + k * 2), flare(0, 0, k), ...[0, 1, 2].flatMap((i) => { const a = (k * 0.9 + i * 2.1); return ghost(Math.round(18 + Math.cos(a) * 18), Math.round(18 + Math.sin(a) * 10), k + i); })],
      fx: k === 2 ? [["star", 20, -10, GREEN], ["note", 30, -8, GHOST]] : [], ms: 220 })).concat([{ ms: 400 }]) },
    // The checks failed: sirens. He kneels and sets his tomb slab before him, the candles pinched out: a
    // gravestone, nothing more, and a wisp that looks round it.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...SINK(6), head: [0, 3], blink: 1, moves: SH(13, 0), recolor: { F: DEEP },
      vfx: [["dots", "#55545f", 15, 3, 23, 2], ...(k === 3 ? [wisp(27, 10, k)] : []), ["dots", k % 2 ? SIREN : COP, 0, -6, 1, -6, 0, -5, 1, -5], ["dots", k % 2 ? COP : SIREN, 38, -8, 39, -8, 38, -7, 39, -7]],
      fx: k ? [] : [["bang", 20, -8, SIREN]], ms: 200 })) },
    // An answer about to run out of time: the bell rung fast and short, the candles gone amber, a boot
    // tapping on the stones.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ ...SW(35 + (k % 2) * 2, 30, -90 + (k % 2 ? 12 : -12)), legs: k % 2 ? [LL(0, -2)] : [],
      recolor: { F: AMBER, e: AMBER }, vfx: [toll(37 + (k % 2) * 4, 10, 2 + (k % 2) * 3), ["dots", AMBER, 2, 3, 10, 3]], fx: [B(17, -8)], ms: 160 })) },
    // His crew in the churchyard: the ghost pup, then the toad, then the bat.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  });
}

// The newer clips planned in his full grid: plan, subagent and web.
{
  const NAME = "Gravebell Warden";
  const STONE = "#7a7a84", STONE2 = "#a4a4ae", GHOST = "#e8fffa", GHOSTD = "#8ac8c0", MOSS = "#5a7a4a";
  const grave = (x, y) => pix(x, y, [".s.", "sSs", "sSs", "sss"], { s: STONE, S: STONE2 });
  const GRAVES = [[40, 38], [43, 38], [40, 44], [43, 44]];
  const ghost = (x, y, k) => pix(x, y, [".gg.", "gGGg", "gGGg", k ? "g.g." : ".g.g"], { g: GHOSTD, G: GHOST });
  Object.assign(UNIQUE[NAME], {
    // Planning: the graves of the yard rise in their rows, one by one, the last one marked fresh.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => ({
      head: [1, 2], vfx: [...GRAVES.slice(0, n).flatMap(([x, y]) => grave(x, y)), ...(k === 4 ? [["dots", MOSS, 43, 47, 45, 47]] : [])],
      recolor: k === 4 ? { e: GHOST } : {}, glow: k === 4 ? 1 : 0, ms: k === 3 ? 400 : 260,
    })) },
    // A helper: a ghost slips out of the great bell and drifts away to do his errand.
    subagent: { loop: true, frames: [
      { recolor: { e: GHOST }, glow: 1, ms: 200 },
      { vfx: ghost(4, 40, 0), ms: 180 },
      { vfx: ghost(3, 32, 1), ms: 180 },
      { vfx: ghost(2, 22, 0), ms: 180 },
      { vfx: ghost(1, 12, 1), ms: 180 },
      { vfx: ghost(1, 3, 0), ms: 180 },
      { head: [-1, -1], ms: 300 },
    ] },
    // The web: he rings the hand bell; its toll goes out in rings and an echo comes back.
    web: { loop: true, frames: [
      { gear: [1, 0], ms: 120 },
      { gear: [-1, 0], vfx: [["ring", 36, 9, 4, 3, GHOSTD, true]], ms: 140 },
      { gear: [1, 0], vfx: [["ring", 36, 9, 7, 5, GHOSTD, true]], ms: 140 },
      { vfx: [["ring", 36, 9, 10, 7, "#4a6a66", true]], ms: 200 },
      { head: [1, 0], vfx: [["arc", 50, 9, 8, 150, 210, GHOST, 1]], ms: 200 },
      { head: [1, 0], recolor: { e: GHOST }, glow: 1, vfx: [["arc", 50, 9, 6, 150, 210, GHOSTD, 1]], ms: 300 },
      { ms: 200 },
    ] },
  });
}
