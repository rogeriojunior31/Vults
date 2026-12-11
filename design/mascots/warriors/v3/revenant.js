// Era III. The Barrow Revenant's own clips: a knight who would not stay buried. He is held together
// by ghost-fire alone: the helm sits loose on a broken neck, the fire shows through his ribs, and
// pieces of him come off and go back. His jokes are his body; his work is the rusted sword.
// He keeps a knight's vigil when you stop him (long enough for spiders to web him), hides in his own
// barrow from the sirens, and his company is the barrow's last: a ghost squire who still carries his
// shield, his old comrade's empty helm that hops after him, and a rat with a thimble for a helmet.
{
  const NAME = "Barrow Revenant";
  const GF = "#6af0c8", GF2 = "#d2fff2", GFD = "#24a088", GFX = "#145a50";
  const BONE = "#d4ccb2", BONED = "#a39a80", RUST = "#8a4a2a", RUSTL = "#b86a3a", DIRT = "#5a4a3a", INK = "#120e14";
  const WINE = "#8a2030", BRASS = "#a8903e", BRASSL = "#d2bc6a", PAPER = "#d8ccaa", PAPERD = "#9a8c68";

  // The rusted sword (and the bone arm and hand on it) leaves the drawing and is drawn at a hand.
  WEAPONS[NAME] = { name: "rusted sword", chars: "sSg", cols: [21, 27], pivot: [24, 18.5], angle: 90 };
  const ST = (hx, hy, ang) => ({ drop: [{ chars: "sSgh", rows: [18, 33], cols: [21, 27] }, { chars: "o", rows: [12, 17], cols: [19, 25] }], draw: held([19, 12], "bone", hx, hy, ang, "bone") });
  // His other arm, all bone, lifted from his side.
  const LH = (hx, hy) => ({ drop: { chars: "H", rows: [16, 20], cols: [2, 6] }, draw: [["arm", 5, 14, hx, hy, "bone"], ["hand", hx, hy, "bone"]] });
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // The visor and the ribs: dim, lit, blazing.
  const LIT = { e: GF2, K: GFD }, BLAZE = { e: "#ffffff", K: GF }, COLD = { e: GFD, K: INK };
  const ribs = (c) => ({ K: c });
  const flakes = (...xy) => ["dots", RUST, ...xy];
  // His feet, for steps and jigs.
  const BACK = { rows: [29, 35], cols: [7, 12] }, FRONT = { rows: [29, 35], cols: [13, 18] };

  // Attack: the grave-cleave. He heaves the sword up over the helm and brings it down; the point bites
  // the earth and a crack of ghost-fire runs out ahead of him, the fire spurting up out of it.
  const spurt = (x, h, c = GF) => ["dots", c, ...Array.from({ length: h }, (_, i) => [x + (i % 2), 34 - i]).flat()];
  ACTIONS[NAME] = [
    P(ST(20, 8, -110), { head: [0, -1], recolor: LIT, ms: 220 }),
    P(ST(18, 3, -80), { head: [0, -1], recolor: BLAZE, glow: 1, ms: 160 }),
    P(ST(27, 10, 0), { lean: 1, recolor: BLAZE, vfx: [["arc", 19, 12, 14, -80, 0, GF, 2]], ms: 70 }),
    P(ST(28, 20, 60), { lean: 1, recolor: LIT, vfx: [["arc", 19, 12, 14, -30, 60, GFD, 2]], ms: 70 }),
    P(ST(28, 22, 85), { lean: 1, dy: 1, recolor: LIT, vfx: [["burst", 29, 35, 3, GF]], ms: 120 }),
    P(ST(28, 22, 85), { lean: 1, recolor: LIT, vfx: [["trail", 30, 35, 42, 35, GF], spurt(36, 3), spurt(41, 2, GFD)], ms: 110 }),
    P(ST(28, 22, 85), { lean: 1, recolor: LIT, vfx: [["trail", 30, 35, 54, 35, GFD], spurt(36, 5, GFD), spurt(42, 6), spurt(48, 4), spurt(53, 2, GF2)], ms: 120 }),
    P(ST(28, 22, 85), { recolor: LIT, vfx: [["trail", 34, 35, 58, 35, GFX], spurt(42, 4, GFD), spurt(48, 7, GF), spurt(54, 6, GF2), ["burst", 58, 30, 3, GF]], ms: 130 }),
    P(ST(28, 22, 85), { vfx: [["dots", GFX, 42, 33, 48, 30, 54, 31, 58, 28], ["dots", DIRT, 36, 35, 44, 35, 52, 35]], ms: 160 }),
    { vfx: [["dots", DIRT, 40, 35, 50, 35]], ms: 380 },
  ];

  // Running: plate and bone clatter, the sword stays in his hand point-down.
  RUN[NAME] = { back: BACK, front: FRONT, top: 20, dust: [8, 17] };

  // Done: the knight's salute. He brings the sword up before his visor, the fire in it and in his ribs
  // flares, and he lowers it again.
  DONE[NAME] = [
    P(ST(22, 15, -90), { head: [0, -1], recolor: LIT, ms: 180 }),
    P(ST(22, 14, -90), { head: [0, -1], recolor: BLAZE, glow: 1, vfx: [["burst", 22, -1, 3, GF2]], ms: 140 }),
    P(ST(22, 14, -90), { head: [0, -1], recolor: BLAZE, glow: 1, vfx: [["ring", 22, -1, 4, 3, GF, true], ["dots", GF2, 12, 13, 12, 12]], ms: 320 }),
    P(ST(22, 14, -90), { head: [0, -1], recolor: LIT, vfx: [["ring", 22, -1, 6, 4, GFD, true]], ms: 260 }),
    P(ST(24, 17, 60), { recolor: LIT, ms: 140 }),
    { recolor: LIT, ms: 200 }, { blink: 1, ms: 120 }, { ms: 400 },
  ];

  // Approval: his helm snaps up and the fire in his ribs blazes into a "!" that climbs out of him.
  const BANG = (y, c) => ["dots", c, 12, y, 13, y, 12, y + 1, 13, y + 1, 12, y + 2, 13, y + 2, 12, y + 3, 13, y + 3, 12, y + 5, 13, y + 5, 12, y + 6, 13, y + 6];
  APPROVAL[NAME] = [
    { head: [0, -1], recolor: BLAZE, glow: 1, vfx: [["dots", GF2, 12, 13, 13, 12]], ms: 110 },
    { head: [0, -1], recolor: BLAZE, glow: 1, vfx: [BANG(-8, GF), ["trail", 12, 13, 12, 0, GFD]], lamp: { x: 12, y: -4, r: 8, c: GF }, ms: 280 },
    { head: [1, -1], recolor: LIT, glow: 1, vfx: [BANG(-8, GF2)], lamp: { x: 12, y: -4, r: 8, c: GF }, ms: 280 },
    { head: [1, -1], recolor: BLAZE, glow: 1, vfx: [BANG(-8, GF)], lamp: { x: 12, y: -4, r: 8, c: GF }, ms: 280 },
    { head: [1, -1], blink: 1, vfx: [BANG(-8, GFD)], ms: 140 },
  ];

  // Search: he shades the visor with his bone hand and turns the helm slowly across the field until
  // something far off glints back.
  SEARCH[NAME] = [
    P(LH(16, 4), { head: [0, 0], recolor: LIT, ms: 300 }),
    P(LH(17, 4), { head: [1, 0], recolor: LIT, ms: 300 }),
    P(LH(17, 4), { head: [2, 0], recolor: LIT, ms: 300 }),
    P(LH(17, 4), { head: [2, 0], blink: 1, ms: 120 }),
    P(LH(17, 4), { head: [2, -1], recolor: BLAZE, glow: 1, fx: [["star", 31, 2, GF2], ["bang", 9, -7, GF]], ms: 380 }),
    { ms: 260 },
  ];

  // Fail: his helm falls off. It drops off the broken neck, bounces at his feet and rolls aside, the
  // fire gone out of it; ghost-fire smokes from the empty collar.
  FAIL[NAME] = [
    { head: [0, 2], recolor: COLD, ms: 160 },
    { head: [-1, 10], recolor: COLD, vfx: [["puff", 14, 9, 1]], ms: 110 },
    { head: [-2, 22], recolor: { ...COLD, K: GFX }, vfx: [["puff", 13, 9, 1], ["dots", GFD, 14, 8, 15, 7]], ms: 110 },
    { head: [-6, 24], recolor: { e: GFX, K: GFX }, vfx: [["dots", GFD, 14, 8, 13, 6], ["dots", GFX, 15, 5]], ms: 140 },
    { head: [-8, 25], recolor: { e: GFX, K: GFX }, vfx: [["dots", GFX, 14, 7, 13, 4]], fx: [["dizzy", 6, 18, GFD]], ms: 900 },
    { head: [-8, 25], recolor: { e: INK, K: INK }, vfx: [["dots", GFX, 14, 6]], ms: 700 },
  ];

  // Hello: the bone arm lifts and waves stiffly, joint by joint; the visor winks.
  HELLO[NAME] = [
    P(LH(3, 9), { head: [0, 0], ms: 140 }),
    P(LH(2, 6), { head: [-1, 0], recolor: LIT, ms: 160 }),
    P(LH(0, 5), { head: [-1, 0], recolor: LIT, ms: 160 }),
    P(LH(2, 6), { head: [-1, 0], recolor: LIT, ms: 160 }),
    P(LH(0, 5), { head: [-1, 0], blink: 1, ms: 160 }),
    P(LH(2, 6), { head: [-1, 0], recolor: LIT, ms: 160 }),
    { ms: 400 },
  ];

  // Small props of his: the orders he still carries, a goblet, a moth, a crow, his hound, a spyglass.
  const orders = (k) => pix(1, 9, ["pppppp", "plllpp", "pllllp", "plll" + (k ? "p" : "l") + "p", "ppppwp", "pppwwp"], { p: PAPER, l: PAPERD, w: WINE });
  const goblet = (x, y) => pix(x, y, ["bbb", ".b.", ".b.", "bbb"], { b: BRASS });
  const moth = (x, y, up) => pix(x, y, up ? ["m.m", "mmm", ".m."] : [".m.", "mmm", "m.m"], { m: "#ece4cc" });
  const crow = (x, y, up) => pix(x, y, up ? ["k...k", ".kkkb", "..kk."] : [".....", "kkkkb", "..kk."], { k: "#4a4858", b: "#8a8898" });
  const hound = (x, run, c = GF) => pix(x, 30, run ? ["....gg", "gggggg", "g.g..g", "g...g."] : ["....gg", "gggggg", "gg.gg.", "g.g.g."], { g: c });
  const glass = ["dots", BRASS, 20, 5, 21, 5, 22, 5, 23, 5, 24, 4, 25, 4, 26, 4];

  UNIQUE[NAME] = {
    // Thinking: he scratches the side of his helm with the bone hand, and rust snows down from it.
    think: { loop: true, frames: [
      P(LH(8, 3), { head: [0, 0], ms: 200 }),
      P(LH(9, 2), { head: [0, 0], vfx: [flakes(8, 6)], ms: 160 }),
      P(LH(8, 3), { head: [-1, 0], vfx: [flakes(7, 8, 10, 5)], ms: 160 }),
      P(LH(9, 2), { head: [-1, 0], vfx: [flakes(6, 11, 9, 8, 11, 6)], ms: 160 }),
      P(LH(8, 3), { head: [0, 1], blink: 1, vfx: [flakes(6, 15, 9, 12)], ms: 200 }),
      { head: [0, 1], vfx: [flakes(5, 34, 9, 34)], ms: 400 },
    ] },
    // Reading: the orders he died carrying, still sealed in wax; he reads them again.
    read: { loop: true, frames: [
      P(LH(5, 15), { head: [-2, 1], vfx: orders(0), ms: 600 }),
      P(LH(5, 15), { head: [-2, 2], vfx: orders(1), ms: 600 }),
      P(LH(5, 15), { head: [-2, 1], blink: 1, vfx: orders(0), ms: 140 }),
    ] },
    // Asking: the helm lolls over on the broken neck, nearly sideways, and a "?" of fire hangs over it.
    question: { loop: true, frames: [
      { head: [1, 1], fx: [["ask", 20, -6, GFD]], ms: 200 },
      { head: [2, 2], recolor: LIT, fx: [["ask", 21, -6, GF]], ms: 420 },
      { head: [2, 3], recolor: LIT, fx: [["ask", 21, -6, GF]], ms: 300 },
      { head: [2, 2], blink: 1, fx: [["ask", 21, -6, GFD]], ms: 140 },
    ] },
    // Listening: the helm leans toward the sound, and the fire in his ribs jumps at each ring.
    listen: { loop: true, frames: [
      { head: [1, 0], recolor: ribs(GF), vfx: [["arc", 34, 6, 5, 150, 210, GFD, 1]], ms: 220 },
      { head: [2, 0], recolor: ribs(GFX), vfx: [["arc", 34, 6, 5, 150, 210, GFD, 1], ["arc", 34, 6, 2, 155, 205, GF, 1]], ms: 220 },
      { head: [2, 0], recolor: ribs(GF2), glow: 1, ms: 220 },
      { head: [2, 0], recolor: ribs(GFX), ms: 360 },
      { head: [2, 0], blink: 1, ms: 120 },
    ] },
    // Speaking: the words come out of the visor slit as puffs of ghost-fire.
    speak: { loop: true, frames: [
      { recolor: LIT, fx: [["talk", 19, -7, GF]], vfx: [["dots", GF, 20, 5]], ms: 150 },
      { recolor: COLD, fx: [["talk", 19, -7, GFD]], vfx: [["puff", 21, 4, 1]], ms: 130 },
      { recolor: LIT, fx: [["talk", 19, -7, GF]], vfx: [["dots", GF, 20, 5], ["dots", GFD, 23, 3]], ms: 150 },
      { blink: 1, ms: 110 }, { ms: 300 },
    ] },
    // Swallowing: he drinks from a goblet, and the wine runs straight down through his ribs and
    // puddles at his feet.
    swallow: { loop: false, frames: [
      P(LH(15, 11), { head: [0, -1], vfx: goblet(15, 8), ms: 260 }),
      P(LH(15, 11), { head: [0, -2], vfx: [...goblet(15, 7), ["dots", WINE, 13, 14, 12, 15]], ms: 200 }),
      P(LH(15, 11), { head: [0, -1], vfx: [...goblet(15, 8), ["dots", WINE, 12, 18, 12, 20, 13, 22]], ms: 180 }),
      { head: [0, 1], vfx: [["dots", WINE, 12, 26, 12, 29, 13, 32]], ms: 180 },
      { head: [0, 2], vfx: [["dots", WINE, 11, 35, 12, 35, 13, 35, 14, 35]], ms: 300 },
      { head: [0, 2], blink: 1, vfx: [["dots", WINE, 10, 35, 11, 35, 12, 35, 13, 35, 14, 35, 15, 35]], fx: [["drop", 17, -4, GFD]], ms: 400 },
      { ms: 300 },
    ] },
    // Preening: he polishes the sword with the flat of his bone hand; rust flakes off and the blade
    // glints for once.
    preen: { loop: false, frames: [
      P(LH(22, 22), { head: [1, 1], ms: 200 }),
      P(LH(22, 26), { head: [1, 1], vfx: [flakes(25, 25, 22, 28)], ms: 160 }),
      P(LH(22, 22), { head: [1, 1], vfx: [flakes(25, 30, 22, 33)], ms: 160 }),
      P(LH(22, 28), { head: [1, 1], vfx: [flakes(25, 34, 21, 35)], ms: 160 }),
      { head: [1, 1], fx: [["star", 25, 21, "#ffffff"]], ms: 260 },
      { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Startled: his helm jumps clean off his neck and lands back on crooked.
    startle: { loop: false, frames: [
      { head: [0, -5], recolor: BLAZE, glow: 1, vfx: [["dots", GF, 14, 9, 15, 8, 13, 7]], fx: [["bang", 24, -8, GF]], ms: 120 },
      { head: [0, -3], recolor: BLAZE, glow: 1, fx: [["bang", 24, -8, GF]], ms: 120 },
      { head: [1, 0], recolor: LIT, fx: [["bang", 24, -8, GF]], ms: 300 },
      { head: [1, 1], blink: 1, ms: 160 }, { head: [0, 0], ms: 400 },
    ] },
    // Basking: no sun in the barrow; he stands so still a crow comes down and settles on his helm.
    sun: { loop: true, frames: [
      { recolor: COLD, vfx: crow(28, -6, true), ms: 260 },
      { recolor: COLD, vfx: crow(20, -5, false), ms: 260 },
      { recolor: COLD, vfx: crow(12, -4, true), ms: 260 },
      { recolor: COLD, vfx: crow(11, -3, false), ms: 900 },
      { recolor: COLD, blink: 1, vfx: crow(11, -3, false), ms: 200 },
      { recolor: COLD, vfx: pix(11, -3, [".....", "kkkk.", "..kkb"], { k: "#4a4858", b: "#8a8898" }), ms: 600 },
    ] },
    // Threatening: the sword goes up, the ribs and the visor blaze, fire pours out of the slit and his
    // bones rattle.
    threat: { loop: true, frames: [
      P(ST(18, 4, -80), { recolor: BLAZE, glow: 1, vfx: [["dots", GF, 21, 6, 23, 7, 25, 8], ["dots", GF2, 20, 6]], ms: 360 }),
      P(ST(18, 4, -80), { dx: 1, recolor: BLAZE, glow: 1, vfx: [["dots", GF, 22, 6, 24, 8, 26, 9], ["dots", GFD, 27, 10]], fx: [["vein", 22, -7, GF]], ms: 90 }),
      P(ST(18, 4, -80), { dx: -1, recolor: BLAZE, glow: 1, vfx: [["dots", GF, 22, 6, 24, 8, 26, 9], ["dots", GFD, 27, 10]], fx: [["vein", 22, -7, GF]], ms: 90 }),
      P(ST(18, 4, -80), { recolor: LIT, glow: 1, vfx: [["dots", GFD, 21, 6, 24, 8]], ms: 320 }),
    ] },
    // Gaping: his jaw drops and a moth flutters out of his helm.
    gape: { loop: true, frames: [
      { head: [0, -1], ms: 300 },
      { head: [0, -1], moves: [{ chars: "ok", rows: [9, 9], cols: [20, 25], dy: 1 }], ms: 260 },
      { head: [0, -1], moves: [{ chars: "ok", rows: [9, 9], cols: [20, 25], dy: 1 }], vfx: moth(22, 9, true), ms: 200 },
      { head: [0, -1], vfx: moth(25, 6, false), ms: 180 },
      { vfx: moth(28, 3, true), ms: 180 },
      { vfx: moth(31, 0, false), ms: 180 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Taking off: the fire in his ribs roars and lifts him, his feet hanging; at the top he burns into
    // the cape vulture (transform.js).
    fly: { loop: true, frames: [
      { recolor: { K: GF }, vfx: [["dots", GF, 9, 35, 16, 35]], ms: 180 },
      { dy: -1, recolor: { K: GF2, e: GF2 }, glow: 1, vfx: [["dots", GF, 9, 36, 16, 36], ["dots", GFD, 10, 37, 15, 37]], ms: 140 },
      { dy: -3, recolor: { K: GF2, e: GF2 }, glow: 1, vfx: [["dots", GF, 9, 38, 16, 38, 12, 39], ["dots", GFD, 10, 40, 15, 40]], ms: 140 },
      { dy: -5, recolor: { K: GF2, e: GF2 }, glow: 1, vfx: [["dots", GF, 10, 40, 15, 40], ["dots", GFX, 12, 42]], ms: 160 },
      { dy: -6, recolor: { K: GF2 }, glow: 1, vfx: [["dots", GFD, 11, 41, 14, 42]], ms: 180 },
    ] },
    // Editing: he holds the blade level and runs a whetstone down it; sparks jump off the edge.
    edit: { loop: true, frames: [
      P(ST(19, 15, 0), LH(22, 14), { head: [1, 1], vfx: [["dots", "#7a7a84", 21, 13, 22, 13, 23, 13]], ms: 160 }),
      P(ST(19, 15, 0), LH(26, 14), { head: [1, 1], vfx: [["dots", "#7a7a84", 25, 13, 26, 13, 27, 13]], fx: [["spark", 27, 16, "#ffd25a"]], ms: 140 }),
      P(ST(19, 15, 0), LH(30, 14), { head: [1, 1], vfx: [["dots", "#7a7a84", 29, 13, 30, 13, 31, 13]], fx: [["spark", 31, 16, "#ffd25a"]], ms: 140 }),
      P(ST(19, 15, 0), { head: [1, 1], fx: [["star", 30, 14, "#ffffff"]], ms: 260 }),
    ] },
    // Planning: he draws the battle in the dirt with the sword's point: a line, then an arrow, then the
    // mark where it ends.
    plan: { loop: true, frames: [
      P(ST(26, 22, 75), { head: [1, 2], ms: 240 }),
      P(ST(28, 22, 75), { head: [1, 2], vfx: [["dots", DIRT, 29, 35, 30, 35, 31, 35]], ms: 200 }),
      P(ST(30, 22, 75), { head: [1, 2], vfx: [["dots", DIRT, 29, 35, 30, 35, 31, 35, 32, 35, 33, 35, 32, 34]], ms: 200 }),
      P(ST(28, 22, 80), { head: [1, 2], recolor: LIT, vfx: [["dots", DIRT, 29, 35, 30, 35, 31, 35, 32, 35, 33, 35, 32, 34], ["dots", GF, 33, 34, 33, 35, 32, 33]], ms: 420 }),
      P(ST(28, 22, 80), { head: [1, 2], blink: 1, vfx: [["dots", DIRT, 29, 35, 30, 35, 31, 35, 32, 35, 33, 35, 32, 34], ["dots", GFD, 33, 34, 33, 35, 32, 33]], ms: 140 }),
    ] },
    // A helper: he whistles through his visor and his old hound, a ghost now, bounds out from behind
    // him and runs off on the errand.
    subagent: { loop: true, frames: [
      { head: [1, 0], recolor: LIT, fx: [["note", 21, -6, GF]], ms: 240 },
      { head: [1, 0], recolor: LIT, fx: [["note", 23, -7, GFD]], vfx: hound(0, false, GFD), ms: 160 },
      { head: [1, 1], vfx: hound(9, true), ms: 120 },
      { head: [1, 1], vfx: hound(17, false), ms: 120 },
      { head: [1, 1], vfx: hound(25, true), ms: 120 },
      { head: [1, 0], vfx: hound(30, false, GFD), ms: 120 },
      { head: [1, 0], vfx: [["dots", GFX, 33, 31, 32, 33]], ms: 200 },
      { blink: 1, ms: 300 },
    ] },
    // The web: an old brass spyglass to the visor, swung slowly along the horizon, until something far
    // away catches the light.
    web: { loop: true, frames: [
      P(LH(19, 6), { head: [0, 0], vfx: [glass], ms: 300 }),
      P(LH(19, 6), { head: [0, -1], vfx: [glass, ["dots", BRASSL, 26, 3]], ms: 300 }),
      P(LH(19, 6), { head: [0, -1], vfx: [glass], ms: 300 }),
      P(LH(19, 6), { head: [0, -1], recolor: BLAZE, glow: 1, vfx: [glass, ["dots", BRASSL, 26, 3]], fx: [["star", 31, -4, GF2]], ms: 380 }),
      P(LH(19, 6), { head: [0, 0], blink: 1, vfx: [glass], ms: 140 }),
      { ms: 260 },
    ] },
  };

  // The clips the island gained last, his own as well.
  const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff", GREEN = "#7ad86a", MOSS = "#4e6a3a", WEB = "#c8d0cc";
  const VERD = "#596a61", VERDD = "#3b4842", STEEL = "#8a8e98", STEELL = "#c8ccd4", RAT = "#6a5a4a", RATD = "#4a3e34";
  // The knight's vigil: the sword planted point-down before him, both hands on its pommel.
  const VIGIL = P(ST(16, 19, 90), LH(14, 19));
  // His company, the barrow's last: a ghost squire who still carries his shield, his old comrade's
  // empty helm that hops after him, and a barrow rat wearing a thimble for a helmet.
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => ({
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0, recolor: f === 6 ? LIT : {}, glow: f === 6 ? 1 : 0,
    vfx: [...squire(28, f), ...(n >= 2 ? comrade(41 + (f < 4 ? f : 0), f) : []), ...(n === 3 ? rat(51 - (f % 4 === 2 ? 1 : 0), f) : [])],
    fx: n >= 2 && f === 2 ? [["note", 47, 20, GF]] : [], ms: 260 })) });
  // A web the barrow's spiders spin under his arm while he waits, `k` threads done, and the spider
  // letting itself down from the pauldron.
  const web = (k) => {
    const lines = [["trail", 3, 18, 0, 30, WEB], ["trail", 3, 18, 6, 30, WEB], ["trail", 1, 24, 5, 24, WEB], ["trail", 0, 28, 6, 28, WEB], ["trail", 2, 21, 4, 21, WEB]];
    const y = 18 + k * 2;
    return [...lines.slice(0, k), ["trail", 1, 17, 1, y - 1, WEB], ...pix(0, y, ["k.k", ".k.", "k.k"], { k: INK })];
  };
  const squire = (x, f) => pix(x, 22 + (f % 4 === 1 ? -1 : 0), [
    "....ggg.....", "...gGGgg....", "...gGgkg....", "....ggg.....", "...gggg..ss.", "..ggggg.svvs", ".gggggggsvQvs",
    ".g.ggggg.svvs", "...gggg...ss.", "...gggg......", "...gg.gg.....", "...g...g.....", "..gg...gg....",
  ], { g: GFD, G: GF, k: INK, s: STEEL, v: VERD, Q: STEELL });
  const comrade = (x, f) => { const y = 28 - [0, 2, 3, 2, 0, 0, 0, 0][f % 8]; return pix(x, y, [
    "...PP....", "..iiiii..", ".iiiiiii.", "iiiiiiiii", "IIIIIIIII", f % 8 === 6 ? "iIIIiIIIi" : "iieeieeii", "iiiiiiiii",
  ], { i: VERD, I: VERDD, e: GF, P: RUST }); };
  const rat = (x, f) => pix(x, 28, [
    "........ss...", ".......ssss..", ".......SSSS..", "...rrrrrrrkr.", (f % 2 ? "tt" : "..") + "rrrrrrrrrrN", (f % 2 ? "..t" : "tt.") + "rrrrrrr...", "...r..r.r....",
  ], { s: STEEL, S: STEELL, r: RAT, k: INK, t: RATD, N: "#c88a8a" });
  // A barrow mound heaped up round him to `h` rows, grass on its crown.
  const mound = (h) => pix(0, 36 - h, Array.from({ length: h }, (_, y) => { const w = Math.min(26, 10 + y * 3), x0 = Math.max(0, 13 - (w >> 1)); return ".".repeat(x0) + (y === 0 ? "g" : "d").repeat(w); }), { g: MOSS, d: DIRT });
  const sirens = (k) => [["dots", k % 2 ? SIREN : COP, 0, -6, 1, -6, 0, -5, 1, -5], ["dots", k % 2 ? COP : SIREN, 28, -7, 29, -7, 28, -6, 29, -6]];
  const JAWD = { chars: "ok", rows: [9, 9], cols: [20, 25], dy: 1 };

  Object.assign(UNIQUE[NAME], {
    // Dancing: a rattling jig. His feet kick in turn, his helm bobs a beat behind his body, his bones
    // knock and the sword twirls in his hand.
    dance: { loop: true, frames: [90, 120, 150, 120, 90, 60, 30, 60].map((ang, k) => P(ST(24, 18.5, ang), {
      dx: k < 4 ? 1 : -1, dy: k % 2 ? -1 : 0, head: [0, k % 2 ? 1 : -1], legs: [{ ...(k % 4 < 2 ? BACK : FRONT), dy: -2 }], recolor: k % 2 ? LIT : {}, glow: k % 2,
      vfx: [["dots", BONED, k % 2 ? 2 : 6, 20, k % 2 ? 8 : 4, 17]], fx: k % 4 === 0 ? [["note", 4, -5, GF]] : [], ms: 180,
    })) },
    // Context nearly full: his armour is too heavy for what holds it. Rust flakes off him, more each
    // beat, the helm sinks onto his chest and he leans on the sword like a crutch.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => P(ST(25, 18 + (n > 1 ? 1 : 0), 80), { head: [0, n], dy: n > 2 ? 1 : 0, band: n > 1 ? 1 : 0, recolor: n % 2 ? LIT : COLD,
      vfx: [flakes(...[[4, 14], [18, 15], [6, 22], [16, 24], [3, 28], [20, 30], [8, 33], [14, 34]].slice(0, 2 + n * 2).map(([x, y]) => [x, y + n]).flat())],
      fx: n === 3 ? [["drop", 20, 1, GF]] : [], ms: n === 3 ? 520 : 380 })) },
    // A tool failed and the job goes on: his knee gives, a rib springs out of his chest; he catches it
    // and pushes it back in with a click.
    stumble: { loop: false, frames: [
      { lean: 1, dy: 1, head: [1, 1], recolor: BLAZE, vfx: [["dots", BONE, 16, 14, 17, 13]], fx: [["bang", 15, -7, GF]], ms: 130 },
      { lean: 1, dy: 1, head: [1, 2], recolor: LIT, vfx: [["dots", BONE, 19, 9, 20, 8, 21, 8], flakes(4, 33, 12, 34)], ms: 180 },
      P(LH(19, 11), { dy: 1, head: [1, 1], recolor: LIT, vfx: [["dots", BONE, 20, 10, 21, 10]], ms: 220 }),
      P(LH(15, 15), { head: [0, 1], recolor: LIT, ms: 200 }),
      P(LH(13, 16), { recolor: BLAZE, glow: 1, fx: [["spark", 14, 15, GF2]], ms: 160 }),
      { blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Before he sleeps: he tips the visor up, his jaw drops in a long yawn, ghost-fire breath comes out
    // of the slit, and the helm sags.
    yawn: { loop: false, frames: [
      { recolor: LIT, ms: 340 },
      { head: [0, -1], moves: [JAWD], blink: 1, recolor: LIT, vfx: [["puff", 26, 9, 1], ["dots", GFD, 28, 7]], ms: 520 },
      { head: [0, -1], moves: [JAWD], blink: 1, recolor: COLD, vfx: [["puff", 28, 7, 2]], ms: 460 },
      { head: [0, 2], band: 1, blink: 1, recolor: { ...COLD, K: GFX }, ms: 900 },
    ] },
    // The user stopped him: he drives the sword into the earth before him and keeps a knight's vigil
    // over it, both hands on the pommel; the fire in him goes low.
    stopped: { loop: false, frames: [
      P(ST(16, 12, 90), { recolor: BLAZE, glow: 1, ms: 160 }),
      P(VIGIL, { dy: 1, recolor: LIT, vfx: [["burst", 16, 35, 2, GFD], ["dots", DIRT, 13, 35, 19, 35, 14, 34]], ms: 220 }),
      P(VIGIL, { head: [0, 1], recolor: COLD, ms: 700 }),
      P(VIGIL, { head: [0, 1], recolor: COLD, blink: 1, ms: 160 }),
      P(VIGIL, { head: [0, 1], recolor: COLD, ms: 700 }),
    ] },
    // Out of turns until the plan resets: he keeps his vigil so long the barrow's spiders spin a web
    // between his helm and his sword.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(VIGIL, { head: [0, 1], blink: k === 4 ? 1 : 0, recolor: k % 3 === 0 ? LIT : COLD,
      vfx: web(k), fx: k === 2 ? [["zs", 9, 7, GFD]] : [], ms: 440 })) },
    // The checks passed: he thrusts the sword up, his ribs blaze and his helm leaps clean off his neck
    // and lands back on it; ghost-fire sparks shower him.
    celebrate: { loop: false, frames: [0, 1, 2, 3, 4].map((k) => P(ST(k % 2 ? 22 : 20, 4, -90), { dy: k % 2 ? -1 : 0, head: [1, [-1, -4, -6, -3, 0][k]],
      recolor: BLAZE, glow: 1,
      vfx: [["burst", k % 2 ? 26 : 8, -3 - (k % 3), 2 + (k % 3), k % 2 ? GF : GF2], ["dots", GF2, 4 + k * 4, 2 + (k % 2), 24 - k * 3, 6]],
      fx: k === 2 ? [["star", 4, -6, GREEN], ["note", 26, -6, GF]] : [], ms: 210 })).concat([{ ms: 400 }]) },
    // The checks failed: sirens. He lies low the way he knows best: the barrow heaps itself back over
    // him to his chest, the visor goes dark, only a knight's grave here.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ head: [0, 1], blink: 1, dy: 2, recolor: { ...COLD, K: INK },
      vfx: [...mound(k === 0 ? 14 : 16), ...sirens(k)], fx: k ? [] : [["bang", 14, -7, SIREN]], ms: 200 })) },
    // An answer about to run out of time: his ribs and visor go amber, his bones rattle and he taps
    // the sword point on the ground, fast.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => P(ST(24, k % 2 ? 17.5 : 18.5, 90), { dx: k % 2 ? 1 : 0, recolor: { e: AMBER, K: k % 2 ? AMBER : GFD }, glow: k % 2,
      vfx: k % 2 ? [] : [["dots", DIRT, 23, 35, 25, 35]], fx: k < 2 ? [["bang", 15, -7, AMBER]] : [["drop", 9, 6, GF]], ms: 140 })) },
    // His company: the squire, then the helm, then the rat.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  });
  // Sleep: the helm sags all the way onto his chest and the visor goes dim; the fire in his ribs
  // breathes slow, the "z" comes up from the ribs, and a moth settles on his helm.
  SLEEP[NAME] = [
    { head: [0, 3], band: 1, recolor: { ...COLD, K: GFX }, fx: [["zs", 9, 7, GFD]], ms: 1300 },
    { head: [0, 3], band: 1, recolor: { ...COLD, K: GFD }, glow: 1, vfx: moth(20, -2, true), fx: [["zs", 9, 7, GFD], ["z", 12, 2, GF]], ms: 900 },
    { head: [0, 3], band: 1, recolor: { ...COLD, K: GFX }, vfx: moth(16, 0, false), ms: 900 },
    { head: [0, 3], band: 1, recolor: { ...COLD, K: GFD }, glow: 1, vfx: moth(14, 1, false), fx: [["z", 12, 2, GF]], ms: 1300 },
    { head: [0, 3], recolor: { ...COLD, K: GFX }, vfx: moth(14, 1, true), ms: 700 },
  ];

  // His bird in the flight: the cape vulture, ghost-fire showing through its ribs, rust falling behind.
  BIRDS[NAME] = {
    id: "gyps-coprotheres", edge: [GFD], essence: [GF, GFD], trail: [RUST, GFD, GFX],
    colours: () => ({}),
    marks: () => {},
    aura: (nx, ny, w, f) => [["dots", GFD, ...scatter(nx, ny + 3, w / 2 - 2, 5, 4, f % 5)], ["dots", RUST, ...scatter(nx, ny + 5, w / 2, 6, 4, 50 + (f % 5))]],
  };
  HEADS[NAME] = { rows: [
    "..iiiii..", ".iiiiiii.", ".iiiikek.", ".IIIIoooo", "..iiioooo", "...pHp...",
  ], pal: { i: "#596a61", I: "#3b4842", k: INK, e: GF, o: BONE, p: "#bba982", H: "#bba982" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
