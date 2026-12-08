// Era II. The Gravebell Warden: the griffon vulture, the great pale Gyps that waits over the dead, as the
// keeper of a grave-church. His weapon is a bell on an iron crook; his gift is the toll: the dead hear it,
// rise as pale lights and go where it sends them. His shield is a tomb slab with two candles on it.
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
  const SH = (dx, dy) => [{ rows: [4, 45], cols: [0, 12], chars: "ygGwF", dx, dy }, { rows: [24, 27], cols: [12, 13], chars: "n", dx, dy }];
  const LL = (dx, dy) => ({ rows: [38, 47], cols: [11, 18], chars: "Iik", dx, dy });
  const RL = (dx, dy) => ({ rows: [38, 47], cols: [19, 27], chars: "Iik", dx, dy });
  // The bell staff in a drawn hand: the drawn arm and the staff leave the drawing.
  const SW = (hx, hy, ang) => ({ drop: [{ chars: "xqQjnN", cols: [30, 39] }, { chars: "fDYz", rows: [18, 27], cols: [27, 31] }], draw: [["limb", 28, 18, hx, hy, 4, "griffon", "bronze"], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "leather"]] });
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["moves", "legs", "drop", "draw", "vfx", "fx"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // Kneeling: the body drops, the staff and the planted shield stay where they stand.
  const SINK = (by) => ({ sink: { by, keep: "xqQjnNygGwF", carry: 0, above: 32 } });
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
  const SNL = (dx, dy) => ({ rows: [38, 47], cols: [16, 24], chars: "iIk", dx, dy });
  const SFL = (dx, dy) => ({ rows: [38, 47], cols: [8, 15], chars: "iIk", dx, dy });
  // The slab, its candles, the fist on its grip and the forearm to it. Only move it while the staff is
  // drawn (SSW): its rim stands next to the staff's cells, and a moved rim would cover them.
  const SSH = (dx, dy) => [{ rows: [6, 46], cols: [24, 33], chars: "ygGwFnN", dx, dy }, { rows: [24, 26], cols: [15, 23], chars: "fYD", dx, dy }];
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
    // Asking: the bell tipped toward you as if to ask the dead, the helm cocked, a pale "?".
    question: { loop: true, frames: [
      { ...SW(36, 28, -65), head: [2, 0], fx: [["ask", 17, -8, GHOST]], ms: 460 },
      { ...SW(36, 28, -65), head: [2, 0], blink: 1, fx: [["ask", 17, -8, PALE]], ms: 140 },
      { ...SW(34, 28, -100), head: [-1, 0], lean: -1, fx: [["ask", 17, -8, GHOST]], ms: 460 },
    ] },
    // Listening: he bends to the ground; under it, small rings come up toward him, the dead talking.
    listen: { loop: true, frames: [
      { head: [-1, 3], band: 1, lean: -1, vfx: [["ring", 4, 47, 6, 2, DEEP, true]], ms: 300 },
      { head: [-1, 3], band: 1, lean: -1, vfx: [["ring", 4, 46, 4, 2, GHOST, true]], ms: 260 },
      { head: [-2, 3], band: 1, lean: -1, legs: [LL(0, -1)], vfx: [["ring", 4, 45, 2, 1, PALE, false], wisp(4, 42)], ms: 300 },
      { head: [-2, 3], band: 1, blink: 1, ms: 140 }, { head: [-1, 2], ms: 320 },
    ] },
    // Speaking: a liturgy; the light of each word out of the slit, the staff knocked down at each line.
    speak: { loop: true, frames: [
      { ...RH(0, -2), fx: [["talk", 24, -7, GHOST]], recolor: GLOW, vfx: [["dots", GHOST, 25, 7, 27, 6]], ms: 200 },
      { dy: 1, head: [0, 1], fx: [["talk", 24, -7, GHOST]], vfx: [["puff", 35, 46, 1]], ms: 160 },
      { head: [1, 0], fx: [["talk", 24, -7, PALE]], vfx: [["dots", PALE, 25, 7, 28, 5]], ms: 220 },
      { blink: 1, ms: 110 }, { ms: 260 },
    ] },
    // Dancing: a slow procession step, side to side, the bell swinging the beat and the shield rocking.
    dance: { loop: true, frames: [
      { ...SW(34, 28, -75), legs: [LL(0, -3)], lean: -1, moves: SH(-1, -2), fx: [["note", 6, -6, GHOST]], vfx: [toll(...bellAt(34, 28, -75), 2)], ms: 260 },
      { ...SW(34, 28, -90), ...SINK(1), dy: 1, vfx: [["puff", 13, 46, 1]], ms: 160 },
      { ...SW(34, 28, -105), legs: [RL(0, -3)], lean: 1, moves: SH(1, -2), fx: [["note", 28, -6, PALE]], vfx: [toll(...bellAt(34, 28, -105), 2)], ms: 260 },
      { ...SW(34, 28, -90), ...SINK(1), dy: 1, vfx: [["puff", 24, 46, 1]], ms: 160 },
    ] },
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
    // Sun: the slab set down, the helm turned up; the ghost-light dims to nothing in the warmth.
    sun: { loop: true, frames: [
      { lean: 1, head: [1, -2], band: -1, moves: SH(0, 1), recolor: { e: "#4a8a74" }, vfx: pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" }), ms: 1000 },
      { lean: 1, head: [1, -2], band: 0, moves: SH(0, 1), blink: 1, vfx: pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" }), ms: 1000 },
    ] },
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
}
