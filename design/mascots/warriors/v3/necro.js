// Era III. The Gravecaller Necromancer's own clips: the hooded vulture as the one who calls the dead
// back: sly, theatrical, never alone. His gift is the skull on his staff, which is awake: it whispers,
// watches, screams, yawns and scouts for him, and the dead answer it out of the ground. His crew is the
// crypt's small dead: a bone cat, a hand that walks on its fingers, a spider living in the skull.
// Every clip keeps the era's ghost-fire.
{
  const NAME = "Gravecaller Necromancer";
  const GF = "#6af0c8", GF2 = "#d2fff2", GFD = "#24a088", GFX = "#145a50";
  const BONE = "#cfc6ae", BONED = "#8e8470", DUST = "#7a7468", INK = "#120e14", MOON = "#e8f4ee", MIST = "#8aa69c";

  // The staff (and the hand on it) leaves the drawing and is drawn at a hand, turned.
  WEAPONS[NAME] = { name: "skull staff", chars: "sSTEJqWw", cols: [22, 28], pivot: [25.5, 15], angle: -90 };
  const STAFF = { chars: "sSTEJqhWw", cols: [22, 28] };
  const ST = (hx, hy, ang) => ({ drop: STAFF, draw: held([21, 13], "necroR", hx, hy, ang, "bone") });
  // His free hand, out of the left sleeve on a drawn arm.
  const LH = (hx, hy) => ({ drop: { chars: "aAhNO", rows: [13, 20], cols: [2, 5] }, draw: [["sleeve", 4, 14, hx, hy, "necroR", null, 1], ["hand", hx, hy, "bone"]] });
  // Turned to you ("front", crypt.js).
  const FR = { side: "front" };
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // The skull's eyes and jaw: lit, bright, dark.
  const LIT = { E: GF2, J: GFD }, DARK = { E: GFX, J: INK };
  const wisp = (x, y, c = GF) => [["dots", c, x, y, x + 1, y, x, y - 1], ["dots", GF2, x, y]];
  const embers = (...xy) => ["dots", GFD, ...xy];
  // A skull of ghost-fire, five by four, its eyes dark.
  const ghost = (x, y, c = GF) => [["dots", c, x + 1, y, x + 2, y, x + 3, y, x, y + 1, x + 2, y + 1, x + 4, y + 1, x, y + 2, x + 1, y + 2, x + 2, y + 2, x + 3, y + 2, x + 4, y + 2, x + 1, y + 3, x + 3, y + 3],
    ["dots", GFX, x + 1, y + 1, x + 3, y + 1]];
  // A bone hand reaching up out of the ground, `h` rows of it showing, wrist at the ground line.
  const HAND = ["b.b.b", "bbbbb", "Bbbbb", ".bbB.", "..b..", "..B..", "..b.."];
  const boneHand = (x, h, ground = 35) => (h > 0 ? pix(x, ground - h + 1, HAND.slice(0, h), { b: BONE, B: BONED }) : []);
  // A small skeleton, the dead he calls to do his errands: 5 wide, 9 tall, risen `h` rows.
  const SKEL = [".bbb.", "bkbkb", ".bbb.", "..B..", "bbBbb", "b.B.b", "..B..", ".b.b.", ".b.b."];
  const skeleton = (x, h, ground = 35, eyes = GF) => (h > 0 ? pix(x, ground - h + 1, SKEL.slice(0, h), { b: BONE, B: BONED, k: eyes }) : []);
  // The rune circle on the ground, an ellipse of ghost-fire.
  const circle = (cx, rx, c = GFD, dotted = true) => ["ring", cx, 35, rx, 1, c, dotted];
  const smoke = (x, y) => ["puff", x, y, 1];

  // Raise the dead: he lifts the staff, the skull wakes and he drives it into the ground; a rune line
  // runs ahead of him, bone hands tear up out of the earth, and ghost-fire skulls fly from the staff.
  ACTIONS[NAME] = [
    { ...ST(25.5, 12, -90), head: [0, -1], recolor: LIT, glow: 1, ms: 220 },
    { ...ST(26.5, 9, -80), head: [1, -1], recolor: LIT, glow: 1, vfx: [...wisp(27, -3), embers(23, -2)], ms: 160 },
    { ...ST(25.5, 16, -90), dy: 1, recolor: LIT, glow: 1, vfx: [["burst", 25, 35, 3, GF], circle(25, 4, GFD, false)], ms: 110 },
    { recolor: LIT, glow: 1, vfx: [["trail", 27, 35, 40, 35, GF], circle(44, 6), ...ghost(29, 0)], ms: 110 },
    { recolor: LIT, glow: 1, vfx: [["trail", 27, 35, 52, 35, GFD], circle(44, 8, GF), ...boneHand(38, 3), ...boneHand(48, 2), ...ghost(36, 1)], ms: 110 },
    { recolor: LIT, glow: 1, vfx: [circle(44, 9, GF), ...boneHand(38, 6), ...boneHand(48, 5), ...boneHand(54, 2), ...ghost(43, 2), ...ghost(30, 0, GFD)], ms: 120 },
    { recolor: LIT, glow: 1, vfx: [circle(44, 10), ...boneHand(38, 7), ...boneHand(48, 7), ...boneHand(54, 5), ...ghost(50, 4), ...ghost(38, 1, GFD), embers(44, 30, 52, 29)], ms: 130 },
    { recolor: LIT, vfx: [circle(44, 10, GFX), ...boneHand(38, 7), ...boneHand(48, 7), ...boneHand(54, 6), ["burst", 57, 6, 4, GF], ...ghost(46, 2)], ms: 130 },
    { vfx: [circle(44, 9, GFX), ...boneHand(38, 5), ...boneHand(48, 6), ...boneHand(54, 4), ["burst", 52, 4, 3, GFD], embers(56, 3, 59, 7)], ms: 130 },
    { vfx: [...boneHand(38, 2), ...boneHand(48, 3), ...boneHand(54, 1), embers(40, 33, 49, 32)], ms: 140 },
    { vfx: [["dots", DUST, 37, 35, 39, 35, 47, 35, 49, 35]], ms: 380 },
  ];

  // Running: the robe swings and the talons show under it; the staff goes along at a slant.
  RUN[NAME] = { back: { rows: [35, 35], cols: [5, 9] }, front: { rows: [35, 35], cols: [13, 17] }, hem: [30, 34], top: 22, dust: [6, 16],
    extra: ST(24.5, 15, -70) };

  // Done: the task is laid to rest. He drives the staff down and a gravestone pushes up out of the earth
  // beside him, a check carved in it that lights with ghost-fire.
  const STONE = [".sss.", "sssss", "sssgs", "gsgss", "sgsss", "sssss", "Sssss"];
  const stone = (h, g = GFD) => (h > 0 ? pix(29, 35 - h + 1, STONE.slice(0, h), { s: "#7e8088", S: "#55575f", g }) : []);
  DONE[NAME] = [
    { ...ST(25.5, 11, -90), recolor: LIT, ms: 180 },
    { ...ST(25.5, 16, -90), dy: 1, recolor: LIT, glow: 1, vfx: [["burst", 25, 35, 2, GF]], ms: 110 },
    { recolor: LIT, vfx: [...stone(2), ["dots", DUST, 28, 35, 34, 35]], ms: 120 },
    { recolor: LIT, vfx: [...stone(5), ["dots", DUST, 28, 34, 34, 34]], ms: 120 },
    { recolor: LIT, vfx: stone(7), ms: 160 },
    { head: [1, 1], recolor: LIT, glow: 1, vfx: [...stone(7, GF2), ["ring", 31, 32, 4, 3, GFD, true]], lamp: { x: 31, y: 32, r: 8, c: GF }, ms: 260 },
    { head: [1, 1], recolor: LIT, vfx: stone(7, GF), ms: 300 },
    { head: [1, 1], blink: 1, vfx: stone(7), ms: 140 }, { vfx: stone(7, GFX), ms: 500 },
  ];

  // Sleep: on his feet, the hood sunk on his chest, leaning on the staff; the skull keeps watch with one
  // eye open, and the "z" he breathes is ghost-fire.
  SLEEP[NAME] = [
    { head: [0, 2], band: 1, blink: 1, recolor: { E: GFX }, fx: [["zs", 18, -3, GFD]], ms: 1400 },
    { head: [0, 2], band: 1, blink: 1, recolor: { E: GFX }, vfx: [["dots", GF, 26, 2]], fx: [["zs", 18, -3, GFD], ["z", 21, -8, GF]], ms: 1400 },
    { head: [0, 2], blink: 1, recolor: { E: GFX }, vfx: [["dots", GF2, 26, 2]], ms: 700 },
  ];

  // Approval: the skull's jaw drops open and a "!" of ghost-fire rises out of it and waits for you.
  const bangAt = (y, c) => [["dots", c, 25, y, 26, y, 25, y + 1, 26, y + 1, 25, y + 2, 26, y + 2, 25, y + 3, 26, y + 3, 25, y + 5, 26, y + 5, 25, y + 6, 26, y + 6]];
  const callLamp = { x: 25, y: -4, r: 8, c: GF };
  APPROVAL[NAME] = [
    { ...FR, dy: -1, recolor: { E: GF2, J: GF }, vfx: bangAt(-5, GFD), ms: 110 },
    { ...FR, gear: [1, 0], recolor: { E: GF2, J: GF, e: GF2 }, glow: 1, vfx: bangAt(-8, GF), lamp: callLamp, ms: 260 },
    { ...FR, head: [1, 0], recolor: { E: GF2, J: GF }, glow: 1, vfx: bangAt(-8, GF2), lamp: callLamp, ms: 260 },
    { ...FR, head: [1, 0], gear: [1, 0], recolor: { E: GF2, J: GF }, glow: 1, vfx: bangAt(-8, GF), lamp: callLamp, ms: 260 },
    { ...FR, head: [1, 0], blink: 1, recolor: LIT, vfx: bangAt(-8, GFD), ms: 140 },
  ];

  // Search: he lowers the staff like a dowsing rod; the skull's eyes throw a beam over the ground until
  // a wisp rises where something lies buried.
  const beam = (x) => [["trail", 28, 24, x, 35, GFD], ["dots", GF, x - 1, 35, x, 35, x + 1, 35]];
  SEARCH[NAME] = [
    { ...ST(23.5, 17, -40), head: [1, 1], lean: 1, recolor: LIT, vfx: beam(29), ms: 260 },
    { ...ST(23.5, 17, -30), head: [2, 1], lean: 1, recolor: LIT, vfx: beam(32), ms: 260 },
    { ...ST(23.5, 17, -50), head: [1, 1], lean: 1, recolor: LIT, vfx: beam(27), ms: 260 },
    { ...ST(23.5, 17, -40), head: [1, 1], blink: 1, recolor: LIT, vfx: beam(30), ms: 120 },
    { ...ST(23.5, 17, -30), head: [2, 1], lean: 1, recolor: { E: "#ffffff", J: GF }, glow: 1, vfx: [...beam(32), ...wisp(32, 33), ...wisp(31, 30, GFD)], fx: [["bang", 15, -7, GF]], ms: 380 },
    { ms: 260 },
  ];

  // Fail: the ghost-fire in the skull gutters and dies; grey smoke comes out of its eyes, its jaw hangs
  // open, and he lets his head sink into the hood.
  FAIL[NAME] = [
    { recolor: { E: GFD, J: INK }, ms: 260 },
    { recolor: DARK, vfx: [smoke(24, -2), smoke(27, -2)], ms: 220 },
    { recolor: DARK, head: [0, 1], vfx: [["puff", 25, -5, 2]], ms: 260 },
    { recolor: DARK, head: [0, 2], band: 1, fx: [["drop", 19, -1, GFD]], ms: 900 },
    { recolor: DARK, head: [0, 2], band: 1, blink: 1, fx: [["drop", 19, 0, GFD]], ms: 140 },
    { recolor: DARK, head: [0, 2], band: 1, ms: 700 },
  ];

  // Hello: the skull clacks its jaw at you and a small ghost pops out of it and waves.
  const waver = (x, y, up) => [...ghost(x, y, GF), ["dots", BONE, x + 5, y + (up ? 0 : 1), x + 6, y + (up ? -1 : 0), x + 6, y + (up ? 1 : 2)], ["dots", GFD, x + 2, y + 4, x + 1, y + 5]];
  HELLO[NAME] = [
    { ...FR, recolor: { J: GF }, ms: 140 }, { ...FR, recolor: { J: INK }, ms: 140 },
    { ...FR, recolor: { J: GF }, vfx: waver(22, -3, false), ms: 160 },
    { ...FR, recolor: LIT, glow: 1, vfx: waver(22, -7, true), ms: 220 },
    { ...FR, recolor: LIT, glow: 1, vfx: waver(22, -7, false), ms: 220 },
    { ...FR, recolor: LIT, glow: 1, vfx: waver(22, -7, true), ms: 220 },
    { ...FR, blink: 1, vfx: [embers(23, -8, 26, -6, 24, -4)], ms: 160 }, { ...FR, ms: 400 },
  ];

  // Thinking: he tips his head to the skull and it whispers: its jaw works and the thought rises
  // from it in three wisps.
  const OPEN = { J: GF }, SHUT = { J: INK };
  const parchment = { p: "#d8ccaa", l: "#9a8c68", r: "#6b5a3a", g: GF, G: GFD };

  // His hand cupped behind the hood: a bone "C" turned to the sound.
  const CUP = LH(3, 6), CUPV = ["dots", BONED, 2, 5, 2, 8];
  // His lower bill, dropped a pixel: the yawn.
  const JAW = { chars: "bB", rows: [8, 9], cols: [17, 22], dy: 1 };
  UNIQUE[NAME] = {
    think: { loop: true, frames: [
      { ...LH(18, 9), head: [0, 0], recolor: SHUT, ms: 300 },
      { ...LH(18, 9), head: [0, -1], recolor: OPEN, vfx: [["arc", 12, -4, 3, -90, 30, GFD, 1]], ms: 260 },
      { ...LH(18, 9), head: [0, -1], recolor: SHUT, vfx: [["arc", 12, -4, 3, -90, 150, GF, 1], ["dots", GF2, 12, -4]], ms: 260 },
      { ...LH(18, 9), head: [0, -1], recolor: OPEN, glow: 1, vfx: [["arc", 12, -4, 3, -90, 270, GF, 1], ["dots", GF2, 12, -4, 11, -4, 12, -5]], ms: 420 },
      { ...LH(18, 9), head: [0, -1], blink: 1, vfx: [["arc", 12, -4, 3, -90, 270, GFD, 1]], ms: 140 },
      { ...LH(18, 9), vfx: [embers(9, -4, 12, -7, 15, -4)], ms: 260 },
    ] },
    // Reading: a grimoire bound in bone floats open before him, its runes lit from inside; he reads down
    // the page and turns it.
    read: { loop: true, frames: [
      { ...LH(8, 21), head: [-1, 1], vfx: grimoire(0), lamp: { x: 8, y: 17, r: 9, c: GF }, ms: 600 },
      { ...LH(8, 21), head: [-1, 2], vfx: grimoire(1), lamp: { x: 8, y: 17, r: 9, c: GF }, ms: 600 },
      { ...LH(8, 21), head: [-1, 2], vfx: grimoire(2), lamp: { x: 8, y: 17, r: 10, c: GF }, ms: 220 },
      { ...LH(8, 21), head: [-1, 1], blink: 1, vfx: grimoire(0), ms: 120 },
    ] },
    // Asking: a "?" of ghost-fire rises from the skull; he and the skull tilt their heads together.
    question: { loop: true, frames: [
      { ...FR, head: [1, 0], recolor: OPEN, vfx: [["dots", GF, 27, -6]], ms: 140 },
      { ...FR, head: [1, 0], recolor: SHUT, vfx: [["dots", GF, 27, -6, 28, -6, 29, -6]], ms: 140 },
      { ...FR, head: [1, 0], gear: [1, 0], recolor: OPEN, vfx: [["dots", GF, 27, -6, 28, -6, 29, -6, 29, -5]], ms: 140 },
      { ...FR, head: [1, 1], gear: [1, 0], recolor: SHUT, vfx: [["dots", GF, 27, -6, 28, -6, 29, -6, 29, -5, 28, -4]], ms: 160 },
      { ...FR, head: [-1, 1], gear: [1, 0], recolor: LIT, glow: 1, vfx: [["dots", GF, 27, -6, 28, -6, 29, -6, 29, -5, 28, -4], ["dots", GF2, 28, -2]], ms: 520 },
      { ...FR, head: [-1, 1], gear: [1, 0], blink: 1, vfx: [["dots", GFD, 27, -6, 28, -6, 29, -6, 29, -5, 28, -4, 28, -2]], ms: 140 },
    ] },
    // Speaking: he talks and the skull talks with him, a beat behind, its jaw clacking.
    speak: { loop: true, frames: [
      { ...FR, band: 1, recolor: SHUT, fx: [["talk", 9, -6, GF2]], ms: 160 },
      { ...FR, recolor: SHUT, fx: [["talk", 9, -6, GFD]], ms: 140 },
      { ...FR, head: [1, 0], recolor: OPEN, fx: [["talk", 26, -7, GF]], ms: 130 },
      { ...FR, head: [1, 0], recolor: SHUT, fx: [["talk", 26, -7, GF]], ms: 110 },
      { ...FR, head: [1, 0], recolor: OPEN, fx: [["talk", 26, -7, GFD]], ms: 130 },
      { ...FR, head: [1, 0], blink: 1, recolor: SHUT, ms: 300 },
    ] },
    // Swallowing: he draws a wisp of ghost-fire out of the skull's jaw and swallows it; his eye flares and
    // the cold comes back out as a breath of mist.
    swallow: { loop: false, frames: [
      { head: [1, -1], recolor: OPEN, vfx: wisp(24, 5), ms: 200 },
      { head: [1, -1], recolor: SHUT, vfx: wisp(22, 7), ms: 160 },
      { head: [0, -1], band: 1, vfx: [["dots", GF, 20, 9]], ms: 200 },
      { band: 1, recolor: { e: GF2 }, glow: 1, ms: 220 },
      { recolor: { e: GF2 }, glow: 1, vfx: [["puff", 23, 7, 1]], ms: 200 },
      { blink: 1, vfx: [["dots", GFD, 25, 5, 26, 4]], ms: 160 }, { ms: 400 },
    ] },
    // Preening: grave dust on his robe; he beats it off with his free hand and it goes up in grey puffs.
    preen: { loop: false, frames: [
      { head: [-1, 1], vfx: [["dots", DUST, 8, 24, 10, 26, 7, 29, 12, 28, 9, 31]], ms: 300 },
      { ...LH(9, 24), head: [-1, 1], vfx: [["puff", 10, 23, 2], ["dots", DUST, 7, 29, 12, 28, 9, 31]], ms: 180 },
      { ...LH(11, 28), head: [-1, 1], vfx: [["puff", 12, 27, 2], ["dots", DUST, 7, 29, 9, 31]], ms: 180 },
      { ...LH(8, 30), head: [-1, 2], vfx: [["puff", 8, 29, 2], ["puff", 11, 23, 1]], ms: 180 },
      { head: [-1, 1], blink: 1, vfx: [["dots", DUST, 4, 34, 13, 35]], ms: 220 }, { ms: 400 },
    ] },
    // Startled: he jumps and the skull screams with him: its jaw wide, its fire bursting out.
    startle: { loop: false, frames: [
      { ...ST(26.5, 10, -75), dy: -3, recolor: { E: "#ffffff", J: GF }, glow: 1, vfx: [["burst", 27, -3, 5, GF]], fx: [["bang", 14, -8, GF]], ms: 120 },
      { ...ST(26.5, 11, -80), dy: -1, recolor: { E: GF2, J: GF }, glow: 1, vfx: [embers(20, -8, 33, -7, 33, 2, 21, 3, 27, -10)], fx: [["bang", 14, -7, GF]], ms: 130 },
      { recolor: LIT, vfx: [["dots", GFX, 19, -9, 34, -8, 34, 4, 20, 5]], fx: [["bang", 14, -7, GF]], ms: 160 },
      { recolor: LIT, fx: [["bang", 14, -7, GF]], ms: 380 },
      { blink: 1, ms: 110 }, { ms: 400 },
    ] },
    // Threatening: the eyes and the skull blaze, he raises the staff, and a great ghost skull looms over
    // him, its jaw opening.
    threat: { loop: true, frames: [
      { ...ST(25.5, 12, -90), lean: 1, recolor: { e: GF2, E: "#ffffff", J: GF }, glow: 1, vfx: bigSkull(false, GFD), ms: 360 },
      { ...ST(25.5, 12, -90), lean: 1, dx: 1, recolor: { e: GF2, E: "#ffffff", J: GF }, glow: 1, vfx: bigSkull(true, GF), fx: [["vein", 18, -6, GF]], ms: 90 },
      { ...ST(25.5, 12, -90), lean: 1, dx: -1, recolor: { e: GF2, E: "#ffffff", J: GF }, glow: 1, vfx: bigSkull(true, GF), fx: [["vein", 18, -6, GF]], ms: 90 },
      { ...ST(25.5, 12, -90), lean: 1, recolor: { e: GF2, E: GF2, J: GF }, glow: 1, vfx: bigSkull(false, GF), ms: 320 },
    ] },
    // Gaping: a long yawn under the hood, and the breath that comes out is a little ghost-fire skull.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, recolor: SHUT, ms: 300 },
      { head: [0, -1], blink: 1, band: 1, moves: [JAW], recolor: SHUT, ms: 260 },
      { head: [0, -1], blink: 1, band: 1, moves: [JAW], recolor: SHUT, vfx: [["puff", 24, 6, 2], ["dots", MIST, 26, 4, 27, 5]], ms: 320 },
      { head: [0, -1], blink: 1, recolor: { E: GFD, J: GF }, vfx: [["dots", MIST, 26, 2, 28, 3, 27, 0]], ms: 300 },
      { recolor: { E: GFD, J: GF }, vfx: [["puff", 27, -3, 2], ["dots", MIST, 29, -1]], ms: 300 },
      { recolor: SHUT, vfx: [["dots", MIST, 28, -6, 26, -7, 30, -5]], ms: 220 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Taking off: ghost-fire gathers round his talons and lifts him, the robe hanging; at the top he
    // burns away into the hooded vulture (transform.js) and comes back the same way.
    fly: { loop: true, frames: [
      { recolor: LIT, vfx: [["dots", GF, 6, 35, 15, 35], ["dots", GFD, 9, 34, 12, 34]], ms: 180 },
      { dy: -1, recolor: LIT, glow: 1, vfx: [...wisp(7, 35), ...wisp(14, 35), circle(11, 6, GFD, false)], ms: 140 },
      { dy: -3, recolor: LIT, glow: 1, vfx: [...wisp(6, 34), ...wisp(15, 35), ...wisp(10, 36, GFD), circle(11, 7)], ms: 140 },
      { dy: -5, recolor: LIT, glow: 1, vfx: [...wisp(7, 33), ...wisp(13, 34), ...wisp(10, 35, GF2), circle(11, 7, GFX)], ms: 160 },
      { dy: -6, recolor: LIT, glow: 1, vfx: [...wisp(8, 32), ...wisp(12, 33)], ms: 180 },
    ] },
    // Editing: he carves a rune into the air with the skull at the end of the staff; the line of
    // ghost-fire it leaves grows and then sets.
    edit: { loop: true, frames: [
      { ...ST(24.5, 14, -75), head: [1, 0], recolor: LIT, vfx: [["trail", 28, -1, 28, 1, GF]], ms: 150 },
      { ...ST(25.5, 14, -90), head: [1, 0], recolor: LIT, vfx: [["trail", 28, -1, 30, 3, GF]], fx: [["spark", 29, 2, GF2]], ms: 150 },
      { ...ST(26.5, 14, -105), head: [1, 0], recolor: LIT, vfx: [["trail", 28, -1, 30, 3, GF], ["trail", 30, 3, 32, -1, GF]], fx: [["spark", 31, -2, GF2]], ms: 150 },
      { ...ST(25.5, 14, -90), head: [1, 0], recolor: LIT, glow: 1, vfx: [["trail", 28, -1, 30, 3, GF2], ["trail", 30, 3, 32, -1, GF2], ["dots", GF2, 30, -2]], ms: 200 },
      { head: [1, 0], vfx: [["trail", 28, -1, 30, 3, GFD], ["trail", 30, 3, 32, -1, GFD]], ms: 260 },
    ] },
    // Planning (new): he unrolls a burial map in his free hand and the skull marks the way on it: three
    // ghost-fire marks light one after another, and the last becomes an X.
    plan: { loop: true, frames: [
      { ...LH(11, 18), head: [0, 1], vfx: map(0, 0), ms: 260 },
      { ...LH(11, 18), head: [0, 1], vfx: map(1, 0), ms: 220 },
      { ...LH(11, 18), head: [-1, 1], recolor: LIT, vfx: map(1, 1), ms: 300 },
      { ...LH(11, 18), head: [0, 1], recolor: LIT, vfx: map(1, 2), ms: 300 },
      { ...LH(11, 18), head: [0, 1], recolor: LIT, glow: 1, vfx: map(1, 3), ms: 420 },
      { ...LH(11, 18), head: [0, 1], blink: 1, vfx: map(1, 3), ms: 120 },
    ] },
    // A helper (new): he strikes the ground and a little skeleton climbs out of it, its eyes lit with his
    // fire; it salutes him and runs off on his errand.
    subagent: { loop: true, frames: [
      { ...ST(25.5, 13, -90), recolor: LIT, ms: 200 },
      { dy: 1, recolor: LIT, glow: 1, vfx: [["burst", 25, 35, 2, GF], circle(30, 3, GF, false)], ms: 110 },
      { recolor: LIT, vfx: [circle(30, 3), ...skeleton(28, 3)], ms: 150 },
      { head: [1, 1], recolor: LIT, vfx: [circle(30, 3, GFX), ...skeleton(28, 6)], ms: 150 },
      { head: [1, 1], vfx: [...skeleton(28, 9), ["dots", DUST, 27, 35, 33, 35]], ms: 220 },
      { head: [1, 1], vfx: [...skeleton(28, 9, 35, GF2), ["dots", BONE, 33, 27]], ms: 260 },
      { head: [1, 0], vfx: skeleton(30, 9), ms: 120 },
      { head: [1, 0], vfx: skeleton(32, 9), ms: 120 },
      { head: [1, 0], blink: 1, vfx: [["dots", DUST, 33, 35, 31, 34]], ms: 300 },
    ] },
    // The web (new): the skull leaves the staff as a ghost and flies out to look far away for him; its
    // sight comes back as a cold beam, and it returns to the staff.
    web: { loop: true, frames: [
      { head: [1, 0], recolor: LIT, glow: 1, ms: 200 },
      { head: [1, -1], recolor: DARK, vfx: [...ghost(25, -4), ["dots", GFD, 25, 1, 26, 0]], ms: 140 },
      { head: [1, -1], recolor: DARK, vfx: [...ghost(28, -6), ["dots", GFX, 26, -2]], ms: 140 },
      { head: [1, -1], recolor: DARK, vfx: [...ghost(31, -7, GFD)], ms: 140 },
      { head: [1, -1], recolor: DARK, vfx: [["trail", 21, -2, 33, -6, GFD], ["dots", GF2, 33, -6, 32, -7]], ms: 260 },
      { head: [1, -1], recolor: DARK, blink: 1, vfx: [["trail", 21, -2, 33, -6, GFX]], ms: 120 },
      { head: [1, -1], recolor: DARK, vfx: [["trail", 21, -2, 33, -4, GFD], ["dots", GF2, 33, -4]], fx: [["spark", 30, -8, GF2]], ms: 280 },
      { head: [1, 0], recolor: DARK, vfx: ghost(28, -5), ms: 140 },
      { head: [1, 0], recolor: LIT, glow: 1, vfx: [["ring", 25, 2, 3, 3, GF, true]], ms: 200 },
    ] },
  };

  // The clips the island gained last, his own as well.
  const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff", TOMB = "#7e8088", TOMBD = "#55575f";
  // His crew, the crypt's small dead: a bone cat with fire for eyes, a hand that walks on its fingers,
  // and a spider that lives in the skull and lets itself down from its jaw.
  const cat = (x, f) => pix(x, 26, [
    "B...B.....", "BB.BB.....", "bbbbb.....", f % 4 === 3 ? "bkbkb....." : "bgbgb.....", "bbkbb.....", ".bbb..." + (f % 2 ? "T.." : ".T."),
    ".bBbBBbb" + (f % 2 ? "T." : ".T"), ".bBbBbBbT.", ".bb.bbbbb.", ".B..B.B.B.",
  ], { b: BONE, B: BONED, g: GF, k: INK, T: BONED });
  const crawler = (x, f) => pix(x, 32, f % 2 ? ["b.b.b..", "bbbbbBB", "Bbbbb..", ".b.b.b."] : [".b.b.b.", "bbbbbBB", "Bbbbb..", "b.b.b.."], { b: BONE, B: BONED });
  const spider = (f) => { const y = 7 + [0, 3, 6, 3][f % 4]; return [["trail", 28, 3, 28, y - 1, "#b8c4bc"], ...pix(26, y, ["s.s.s", ".SgS.", "s.s.s"], { s: BONED, S: BONE, g: GF })]; };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => ({
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0, recolor: f === 6 ? LIT : {}, glow: f === 6 ? 1 : 0,
    vfx: [...cat(32, f), ...(f === 6 ? wisp(34, 24) : []),
      ...(n >= 2 ? crawler(46 + [0, 1, 2, 1][f % 4], f) : []),
      ...(n === 3 ? spider(f) : [])],
    ms: 260 })) });
  // A tombstone tall enough to hide behind, a cross carved in it.
  const tomb = (cross) => pix(4, 17, Array.from({ length: 19 }, (_, y) => Array.from({ length: 15 }, (_, x) => {
    if ((y === 0 && (x < 3 || x > 11)) || (y === 1 && (x < 1 || x > 13))) return ".";
    if (((x === 7 && y >= 3 && y <= 10) || (y === 5 && x >= 5 && x <= 9))) return "g";
    return x >= 13 || y === 18 ? "S" : "s";
  }).join("")), { s: TOMB, S: TOMBD, g: cross });
  // The hourglass he keeps by him: bone ends, ghost-fire for sand, running down over `k`.
  const hourglass = (k) => pix(29, 29, ["BBBBB", k < 2 ? ".ggg." : k < 4 ? "..g.." : ".....", "..g..", "..g..", k < 2 ? "....." : k < 4 ? "..g.." : ".ggg.", "BBBBB", ".B.B."], { B: BONED, g: k % 2 ? GF : GFD });
  const sirens = (k) => [["dots", k % 2 ? SIREN : COP, 0, -6, 1, -6, 0, -5, 1, -5], ["dots", k % 2 ? COP : SIREN, 30, -8, 31, -8, 30, -7, 31, -7]];

  Object.assign(UNIQUE[NAME], {
    // Listening: the skull hears it first and turns; the sound comes in from the right as cold rings,
    // nearer each beat, and he cups his hand behind the hood and leans into it.
    listen: { loop: true, frames: [
      { gear: [1, 0], recolor: LIT, vfx: [["arc", 40, 2, 7, 150, 210, GFX, 1]], ms: 220 },
      { gear: [1, 0], recolor: LIT, vfx: [["arc", 38, 2, 6, 150, 210, GFD, 1], ["arc", 40, 2, 9, 155, 205, GFX, 1]], ms: 220 },
      { ...CUP, gear: [1, 0], head: [1, 0], recolor: LIT, vfx: [CUPV, ["arc", 36, 2, 5, 150, 210, GF, 1], ["arc", 38, 2, 8, 155, 205, GFD, 1]], ms: 260 },
      { ...CUP, gear: [1, 0], head: [1, 0], lean: 1, recolor: { E: GF2, J: GF }, glow: 1, vfx: [CUPV, ["arc", 34, 2, 4, 150, 210, GF2, 1], ["arc", 36, 2, 7, 155, 205, GF, 1]], ms: 360 },
      { ...CUP, head: [1, 0], lean: 1, blink: 1, vfx: [CUPV, ["arc", 35, 2, 6, 155, 205, GFD, 1]], ms: 140 },
      { ...CUP, head: [1, 0], recolor: LIT, vfx: [CUPV], ms: 300 },
    ] },
    // Dancing: three ghost-fire wisps circle him like partners; he sways and bobs, the staff keeps the
    // time, and the dead keep it with him: a bone hand comes up out of the ground on each side, in turn.
    dance: { loop: true, frames: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const a = (n) => (k / 8 + n / 3) * Math.PI * 2, at = (n) => [Math.round(13 + Math.cos(a(n)) * 14), Math.round(13 + Math.sin(a(n)) * 6)];
      const side = k % 4 < 2 ? 1 : -1, up = k % 2 === 0;
      return { ...ST(side > 0 ? 26.5 : 24.5, up ? 13 : 14, side > 0 ? -80 : -100), dx: side, dy: up ? -1 : 0, head: [side > 0 ? 1 : 0, up ? -1 : 0], band: up ? 0 : 1,
        recolor: up ? { E: GF2, J: GF } : LIT, glow: up ? 1 : 0,
        vfx: [...[0, 1, 2].flatMap((n) => wisp(...at(n), n ? GFD : GF)), ...boneHand(-1, side > 0 ? (up ? 4 : 2) : 0), ...boneHand(26, side < 0 ? (up ? 4 : 2) : 0)],
        ms: 180 };
    }) },
    // Basking: he has no sun; he lifts his face to the moon, eyes shut, the skull's fire low. A bat
    // crosses the moon, wheels and lands on the skull, and he opens an eye to it.
    sun: { loop: true, frames: [
      { head: [0, -1], blink: 1, recolor: { E: GFD }, vfx: [...moon(0), ...bat(12, -6)], ms: 420 },
      { head: [0, -1], blink: 1, recolor: { E: GFD }, vfx: [...moon(0), ...bat(5, -7, 1)], ms: 420 },
      { head: [0, -1], blink: 1, band: 1, recolor: { E: GFD }, vfx: [...moon(1), ...bat(0, -10)], ms: 420 },
      { head: [0, -1], blink: 1, band: 1, recolor: { E: GFD }, vfx: [...moon(1), ...bat(9, -11, 1)], ms: 420 },
      { head: [0, -1], blink: 1, recolor: { E: GFD }, vfx: [...moon(0), ...bat(18, -8)], ms: 420 },
      { head: [1, -1], recolor: { E: GF }, vfx: [...moon(0), ...bat(23, -3, 1)], ms: 700 },
      { head: [1, -1], blink: 1, band: 1, recolor: { E: GFD }, vfx: [...moon(1), ...bat(23, -3, 1)], ms: 900 },
    ] },
    // Context nearly full: the dead all want a word with him at once. Bone hands come up and take
    // hold of his hem, more each beat, small ghosts pile onto his hood, and he bows under them.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => ({ ...FR, head: [0, n > 1 ? 1 : 0], dy: n > 2 ? 1 : 0, band: n > 1 ? 1 : 0, recolor: n > 1 ? { E: GFD, J: GF } : LIT,
      vfx: [...[[2, 4], [8, 3], [16, 4], [21, 3]].slice(0, n + 1).flatMap(([x, h]) => boneHand(x, h)),
        ...[[9, -5], [15, -7], [3, -3], [19, -6]].slice(0, n + 1).flatMap(([x, y], i) => ghost(x, y + (n > 2 ? 1 : 0), i % 2 ? GFD : GF))],
      fx: n === 3 ? [["drop", 22, 3, GF]] : [], ms: n === 3 ? 520 : 380 })) },
    // A tool failed and the job goes on: he treads on his own hem and pitches forward; the skull
    // shrieks, he catches himself on the staff, and beats the grave dust off his robe.
    stumble: { loop: false, frames: [
      { ...ST(26.5, 13, -75), lean: 1, dx: 1, head: [1, 1], recolor: { E: "#ffffff", J: GF }, glow: 1, vfx: [["dots", DUST, 3, 35, 5, 35]], fx: [["bang", 15, -8, GF]], ms: 130 },
      { ...ST(27.5, 16, -60), lean: 2, dx: 2, head: [2, 2], recolor: { E: GF2, J: GF }, vfx: [smoke(4, 34), embers(26, -1, 29, 1)], ms: 160 },
      { ...ST(26.5, 15, -80), lean: 1, dx: 1, head: [1, 1], recolor: LIT, ms: 240 },
      { head: [0, 1], blink: 1, ms: 160 },
      { ...LH(9, 24), head: [-1, 1], vfx: [["puff", 10, 23, 1], ["dots", DUST, 8, 27, 11, 29]], ms: 220 },
      { ...LH(10, 28), head: [-1, 1], vfx: [["puff", 11, 27, 1]], ms: 220 }, { ms: 400 },
    ] },
    // Before he sleeps: the skull yawns first, its jaw wide; he catches it and yawns too, a breath of
    // mist, and the fire in both of them burns down.
    yawn: { loop: false, frames: [
      { gear: [1, 0], recolor: { E: GFD, J: GF }, ms: 360 },
      { head: [0, -1], moves: [JAW], blink: 1, recolor: { E: GFD, J: GF }, vfx: [["puff", 23, 6, 1], ["dots", MIST, 25, 4, 26, 5]], ms: 460 },
      { head: [0, 1], blink: 1, recolor: { E: GFX, J: INK }, vfx: [...wisp(26, -2, GFD)], ms: 500 },
      { head: [0, 2], band: 1, blink: 1, recolor: DARK, ms: 900 },
    ] },
    // The user stopped him: he drives the staff down, the skull's fire is snuffed out in smoke, and he
    // raises his bare hand, palm out: the dead stay where they are.
    stopped: { loop: false, frames: [
      { ...FR, recolor: LIT, glow: 1, ms: 160 },
      { ...FR, gear: [0, 2], dy: 1, recolor: { E: GFD, J: INK }, vfx: [["burst", 25, 35, 2, GFD], smoke(24, -2)], ms: 200 },
      { ...FR, ...LH(3, 8), gear: [0, 2], recolor: DARK, vfx: [smoke(26, -4), ...boneHand(9, 2), ...boneHand(17, 2)], ms: 300 },
      { ...FR, ...LH(3, 8), gear: [0, 2], recolor: DARK, vfx: [...boneHand(9, 1), ...boneHand(17, 1)], ms: 400 },
      { ...FR, ...LH(3, 8), gear: [0, 2], recolor: DARK, blink: 1, ms: 160 },
      { ...FR, gear: [0, 2], head: [0, 1], recolor: DARK, ms: 700 },
    ] },
    // Out of turns until the plan resets: he sets a bone hourglass on the ground and watches the
    // ghost-fire run down; the skull dozes with one eye open.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ head: [1, 1], blink: k === 4 ? 1 : 0, recolor: { E: k % 3 === 0 ? GFD : GFX, J: INK },
      vfx: [...hourglass(k), ...(k === 5 ? [["dots", GFX, 31, 27]] : [])], fx: k === 2 ? [["zs", 27, -5, GFD]] : [], ms: 440 })) },
    // The checks passed: he raises the staff high and waves it; ghost-fire skulls burst over him like
    // fireworks, and the dead clap from the ground.
    celebrate: { loop: false, frames: [0, 1, 2, 3, 4].map((k) => ({ ...FR, ...ST(k % 2 ? 27.5 : 24.5, 9, k % 2 ? -70 : -105), dy: k % 2 ? -1 : 0, head: [1, -1],
      recolor: { E: "#ffffff", J: GF, e: GF2 }, glow: 1,
      vfx: [...ghost(k % 2 ? 4 : 16, -6 - k, GF), ...ghost(k % 2 ? 18 : 6, -3 - k, GFD), ...boneHand(1, k % 2 ? 4 : 2), ...boneHand(9, k % 2 ? 2 : 4), ...boneHand(18, k % 2 ? 4 : 2), embers(12, -8 - k, 22, -6)],
      fx: k === 2 ? [["bang", 13, -10, GF]] : [], ms: 210 })).concat([{ ...FR, ms: 400 }]) },
    // The checks failed: sirens. He pulls the hood shut, the skull goes dark, and a tombstone comes up
    // in front of him: one more grave in the yard, nothing to see.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ head: [0, 2], blink: 1, band: 1, recolor: k === 3 ? { E: GFD, J: INK } : DARK,
      vfx: [...tomb(k === 3 ? GFX : TOMBD), ...sirens(k)], fx: k ? [] : [["bang", 14, -8, SIREN]], ms: 200 })) },
    // An answer about to run out of time: the skull's eyes go amber and its jaw chatters, he taps the
    // staff on the ground, fast, and sweats ghost-fire.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ ...ST(25.5, k % 2 ? 14 : 12, -90), head: [1, 0], recolor: { e: AMBER, E: AMBER, J: k % 2 ? AMBER : INK },
      vfx: k % 2 ? [["dots", DUST, 24, 35, 27, 35]] : [], fx: k < 2 ? [["bang", 15, -8, AMBER]] : [["drop", 11, -1, GF]], ms: 150 })) },
    // His crew: the bone cat, then the hand, then the spider.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  });

  // The grimoire: bone covers, a page of runes; `k` turns the page.
  function grimoire(k) {
    const page = k === 2 ? ["rrrrrrr", "rppppGr", "rpGppGr", "rpppGpr", "rrrrrrr"] : ["rrrrrrr", "rplplpr", k ? "rpgplpr" : "rplpgpr", "rpplgpr", "rrrrrrr"];
    return pix(5, 15, page, { ...parchment, r: BONED, p: "#2a3b36", l: GFD });
  }
  // The moon he basks in, up and behind him; its halo breathes.
  function moon(k) {
    return [...pix(1, -7, [".mm.", "mmmM", "mmMM", ".MM."], { m: MOON, M: "#b8c8c0" }), ["ring", 3, -5, k ? 5 : 4, k ? 4 : 3, GFX, true]];
  }
  // A bat, wings up or down.
  function bat(x, y, up) {
    return pix(x, y, up ? ["w...w", "ww.ww", "..b.."] : ["..b..", "wwbww", "w...w"], { w: "#6a6078", b: "#2a2430" });
  }
  // The great ghost skull over his head, its jaw shut or open.
  function bigSkull(open, c) {
    const rows = ["..ggggg..", ".ggggggg.", "gg.ggg.gg", "gg.ggg.gg", "ggggggggg", ".gg.g.gg.", open ? "........." : ".g.g.g.g.", open ? ".g.g.g.g." : "........."];
    return pix(8, -8, rows, { g: c });
  }
  // The burial map in his hand: rolled shut (0) or open, with `n` of its three marks lit.
  function map(open, n) {
    if (!open) return pix(10, 15, ["rr", "pp", "pp", "rr"], parchment);
    const rows = ["rrrrrrrr", "pplpplpp", "plpp" + (n > 1 ? "g" : "l") + "plp", "p" + (n > 0 ? "g" : "l") + "pplppp", "pplp" + (n > 2 ? "G" : "p") + "p" + (n > 2 ? "G" : "l") + "p", "pppp" + (n > 2 ? "pG" : "lp") + "pp", "rrrrrrrr"];
    return [...pix(5, 13, rows, parchment), ...(n > 2 ? [["dots", GF2, 10, 18]] : [])];
  }

  // His bird in the flight: the hooded vulture, wings edged in ghost-fire, wisps falling off it.
  BIRDS[NAME] = {
    id: "necrosyrtes", edge: [GFD], essence: [GF, GFD], trail: [GF, GFD, GFX],
    colours: (f) => ({ j: f % 2 ? GF : GF2, z: GFD }),
    marks: () => {},
    aura: (nx, ny, w, f) => [["dots", GF, ...scatter(nx, ny + 2, w / 2, 6, 6, f % 5)], ["dots", GFX, ...scatter(nx, ny + 4, w / 2 + 2, 7, 5, 30 + (f % 5))]],
  };
  HEADS[NAME] = { rows: [
    "..YKcc...", ".YKcccx..", ".KcCddd..", ".cCfkefbb", ".cCfofbbB", "...xcx...",
  ], pal: { Y: "#4e6a5e", K: "#36504a", c: "#263a34", x: "#1a2824", C: "#070b0a", d: "#d6d0c4", f: "#946468", o: "#6a4448", k: INK, e: GF, b: "#b4a47e", B: "#6e6450" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
