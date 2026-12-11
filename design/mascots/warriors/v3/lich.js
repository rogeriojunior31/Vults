// Era III. The Ashen Lich's own clips: a skull-faced king whose heart beats in a jar on his chest.
// Where the Necromancer works through his staff and the dead, the Lich works through himself: the
// crown's three flames, the jar, the bone hand, frost and ash. He is a cold, proud king: he goes cold
// instead of sleeping, waits on a candle, turns to a statue of ice for the sirens, and keeps a small
// dead court (a bone hound at his feet, a skeleton herald with a horn, a candelabra that lights itself).
{
  const NAME = "Ashen Lich";
  const GF = "#6af0c8", GF2 = "#d2fff2", GFD = "#24a088", GFX = "#145a50";
  const BONE = "#d4ccb2", BONED = "#a39a80", ASH = "#8c8890", ASHD = "#5c5862", INK = "#120e14", SNOW = "#eef6f4";
  const GOLD = "#d2bc6a", GOLDD = "#a8903e", PLUM = "#55285e", PLUMD = "#3a1c42", STONE = "#6e6a74", STONED = "#4a4650";

  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // His right hand, all bone: the drawn one leaves and a claw is drawn at (x, y) on a sleeved arm.
  const CLAW_UP = ["b.b.b", "bbbbb", ".bbb."], CLAW_FWD = ["bbb.", "bbbb", "bbb.", "b.b."];
  const RH = (x, y, rows = CLAW_UP) => ({
    drop: { chars: "hO", rows: [15, 19], cols: [21, 27] },
    draw: [["arm", 20, 15, x + 1, y + rows.length - 1, "regal"]],
    vfx: pix(x - 1, y - 1, rows, { b: BONE }),
  });
  // His left hand, raised out of the cape to the side of his skull.
  const LH = (x, y) => ({ drop: { chars: "hO", rows: [18, 22], cols: [2, 5] }, draw: [["arm", 5, 15, x, y, "regal"], ["hand", x, y, "bone"]] });
  // The jar's beat and the crown's fire.
  const beat = (c) => ({ P: c, p: c === GF2 ? GF : GFD });
  const OUT = { F: ASHD, G: ASHD };
  const flames = (h0, h1, h2, c = GF2) => [0, 1, 2].flatMap((n) => { const h = [h0, h1, h2][n], x = 10 + n * 4; return h > 0 ? [["dots", c, ...Array.from({ length: h }, (_, i) => [x, -1 - i]).flat()]] : []; });
  const ash = (...xy) => ["dots", ASH, ...xy];
  // The lower half of his beak, dropped a pixel: his jaw open.
  const JAW = { chars: "bk", rows: [9, 10], cols: [20, 26], dy: 1 };
  // A frost shard: a spike pointing right, its tip at (x, y).
  const shard = (x, y) => [["dots", GF2, x, y], ["dots", GF, x - 1, y, x - 2, y, x - 1, y - 1, x - 1, y + 1], ["dots", GFD, x - 3, y, x - 4, y]];

  // Attack: the frost lance. The jar beats, he lifts the bone hand and a shard of ice grows over the
  // palm; he throws it, and it bursts into frost and ash far out in front of him.
  ACTIONS[NAME] = [
    P(RH(22, 13), { recolor: beat(GF2), glow: 1, ms: 160 }),
    P(RH(26, 2), { recolor: beat(GF2), glow: 1, vfx: [["dots", GF, 26, -1, 27, -2, 28, -1], ["dots", GF2, 27, -1]], ms: 160 }),
    P(RH(26, 2), { head: [0, -1], recolor: { ...beat(GF2), F: GF2 }, glow: 1, vfx: [...shard(31, -1), ["ring", 27, -1, 4, 2, GFD, true]], ms: 200 }),
    P(RH(26, 12, CLAW_FWD), { head: [1, 0], recolor: beat(GF), vfx: [["trail", 28, 13, 34, 13, GFD], ...shard(38, 13)], ms: 70 }),
    P(RH(26, 12, CLAW_FWD), { head: [1, 0], vfx: [["trail", 30, 13, 44, 13, GFX], ...shard(48, 13)], ms: 70 }),
    P(RH(26, 12, CLAW_FWD), { head: [1, 0], vfx: [["trail", 40, 13, 52, 13, GFX], ...shard(56, 13)], ms: 60 }),
    P(RH(26, 12, CLAW_FWD), { vfx: [["burst", 57, 13, 5, GF2], ["ring", 57, 13, 4, 4, GF, false]], ms: 110 }),
    { vfx: [["ring", 57, 13, 7, 6, GFD, true], ["dots", GF2, 52, 9, 61, 10, 54, 18, 60, 17], ash(55, 12, 58, 15)], ms: 140 },
    { vfx: [["dots", GFX, 51, 11, 62, 12, 55, 20, 59, 19], ash(54, 16, 57, 19, 60, 22)], ms: 160 },
    { vfx: [ash(53, 22, 58, 25, 61, 28), ["dots", ASHD, 55, 29, 59, 32]], ms: 200 },
    { ms: 360 },
  ];

  // Running: the robe swings, the bone feet show under it.
  RUN[NAME] = { back: { rows: [35, 35], cols: [6, 10] }, front: { rows: [35, 35], cols: [14, 18] }, hem: [30, 34], top: 22, dust: [7, 17] };

  // Done: a royal decree. The crown's flames climb, he brings the hand down like a seal and his sign,
  // a crown of ghost-fire, is stamped in the air beside him; then it falls as ash.
  const SEAL = ["g..g..g", "gg.g.gg", "ggggggg", "g.ggg.g", "ggggggg"];
  const seal = (c) => pix(25, 2, SEAL, { g: c });
  DONE[NAME] = [
    P(RH(26, 3), { recolor: { F: GF2 }, vfx: flames(1, 2, 1), ms: 160 }),
    P(RH(26, 2), { recolor: { F: GF2 }, glow: 1, vfx: flames(2, 3, 2), ms: 160 }),
    P(RH(26, 11, CLAW_FWD), { recolor: { F: GF2, ...beat(GF2) }, glow: 1, vfx: [...flames(2, 3, 2), ...seal(GF2), ["ring", 28, 4, 5, 4, GF, false]], ms: 140 }),
    P(RH(26, 11, CLAW_FWD), { recolor: beat(GF), glow: 1, vfx: [...flames(1, 2, 1, GF), ...seal(GF), ["ring", 28, 4, 7, 5, GFD, true]], ms: 320 }),
    { vfx: [...seal(GFD), ash(26, 9, 30, 10)], ms: 260 },
    { vfx: [ash(25, 12, 28, 14, 31, 13, 27, 18), ["dots", GFX, 26, 3, 30, 4]], ms: 200 },
    { vfx: [ash(26, 22, 30, 25), ["dots", ASHD, 28, 30, 25, 33]], ms: 200 }, { ms: 400 },
  ];

  // Approval: the middle flame of the crown grows tall and becomes a "!" and the jar beats to it.
  const BANG = (y, c) => ["dots", c, 14, y, 15, y, 14, y + 1, 15, y + 1, 14, y + 2, 15, y + 2, 14, y + 3, 15, y + 3, 14, y + 5, 15, y + 5, 14, y + 6, 15, y + 6];
  const crownLamp = { x: 14, y: -3, r: 8, c: GF };
  APPROVAL[NAME] = [
    { recolor: { F: GF2 }, vfx: flames(0, 3, 0), ms: 110 },
    { recolor: { F: GF2, ...beat(GF2) }, glow: 1, vfx: [BANG(-8, GF)], lamp: crownLamp, ms: 280 },
    { head: [1, 0], recolor: { F: GF2, ...beat(GFD) }, glow: 1, vfx: [BANG(-8, GF2)], lamp: crownLamp, ms: 280 },
    { head: [1, 0], recolor: { F: GF2, ...beat(GF2) }, glow: 1, vfx: [BANG(-8, GF)], lamp: crownLamp, ms: 280 },
    { head: [1, 0], blink: 1, vfx: [BANG(-8, GFD)], ms: 140 },
  ];

  // Search: a scrying orb floats over his palm; mist turns in it until a light shows what he wanted.
  const ORB = (k, c = GFD) => [
    ...pix(26, 11, [".ooo.", "ooooo", "ooooo", "ooooo", ".ooo."], { o: PLUMD }),
    ["ring", 28, 13, 2, 2, GFD, false],
    ["dots", c, ...[[27, 12, 29, 14], [29, 12, 27, 14], [28, 12, 28, 14], [27, 13, 29, 13]][k % 4]],
  ];
  SEARCH[NAME] = [
    P(RH(28, 17), { head: [1, 1], vfx: ORB(0), lamp: { x: 28, y: 13, r: 7, c: GF }, ms: 240 }),
    P(RH(28, 17), { head: [1, 1], vfx: ORB(1), lamp: { x: 28, y: 13, r: 7, c: GF }, ms: 240 }),
    P(RH(28, 17), { head: [1, 1], vfx: ORB(2), lamp: { x: 28, y: 13, r: 7, c: GF }, ms: 240 }),
    P(RH(28, 17), { head: [1, 1], blink: 1, vfx: ORB(3), ms: 120 }),
    P(RH(28, 17), { head: [1, 1], recolor: { e: GF2 }, glow: 1, vfx: [...ORB(0, GF2), ["dots", "#ffffff", 28, 13]], lamp: { x: 28, y: 13, r: 10, c: GF2 }, fx: [["bang", 17, -7, GF]], ms: 380 }),
    { ms: 260 },
  ];

  // Fail: the crown's fire goes out, a crack runs across the jar and its light leaks away; ash falls
  // off his shoulders and his skull sinks.
  const CRACK = ["dots", INK, 12, 16, 13, 17, 12, 18];
  FAIL[NAME] = [
    { recolor: { F: GFD, ...beat(GFD) }, vfx: [CRACK], ms: 220 },
    { recolor: { ...OUT, ...beat(GFX) }, vfx: [CRACK, ["puff", 10, -2, 1], ["puff", 18, -2, 1]], ms: 220 },
    { recolor: { ...OUT, ...beat(GFX), e: GFD }, head: [0, 1], vfx: [CRACK, ["dots", GFD, 13, 19, 12, 21], ash(4, 14, 20, 15)], ms: 260 },
    { recolor: { ...OUT, ...beat(GFX), e: GFD }, head: [0, 2], band: 1, vfx: [CRACK, ["dots", GFX, 12, 23], ash(4, 18, 21, 19, 6, 22)], ms: 900 },
    { recolor: { ...OUT, ...beat(GFX), e: GFD }, head: [0, 2], band: 1, blink: 1, vfx: [CRACK, ash(5, 26, 20, 24)], ms: 140 },
    { recolor: { ...OUT, ...beat(GFX), e: GFD }, head: [0, 2], band: 1, vfx: [CRACK, ["dots", ASHD, 5, 34, 21, 34]], ms: 700 },
  ];

  // Hello: the bone hand goes up and waves; the crown's three flames wave with it, one after another.
  HELLO[NAME] = [
    P(RH(27, 2), { head: [1, 0], recolor: { F: GF2 }, vfx: flames(2, 1, 0), ms: 150 }),
    P(RH(29, 2), { head: [1, 0], recolor: { F: GF2 }, vfx: flames(1, 2, 1), ms: 150 }),
    P(RH(27, 2), { head: [1, 0], recolor: { F: GF2 }, vfx: flames(0, 1, 2), ms: 150 }),
    P(RH(29, 2), { head: [1, 0], recolor: { F: GF2 }, vfx: flames(1, 2, 1), ms: 150 }),
    P(RH(27, 2), { head: [1, 0], blink: 1, vfx: flames(2, 1, 0, GF), ms: 150 }),
    { ms: 400 },
  ];

  // The tablet he reads: grey stone, a line of runes lit at a time.
  const tablet = (line) => pix(27, 12, ["ssssss", "sllls.", "s.lll.", "slll.s", "ssssss"].map((r, y) => (y === line ? r.replace(/l/g, "g") : r)), { s: STONE, l: STONED, g: GF, ".": null });
  // The small board he plans on, and the crown piece he moves across it.
  const board = (px, py, c = GF) => [...pix(24, 16, ["abababab", "babababa", "abababab"], { a: PLUM, b: GOLDD }), ["dots", c, 24 + px, 15 + py, 24 + px, 14 + py], ["dots", GF2, 24 + px, 13 + py]];
  // A ghost vulture chick, the soul he lets out of the jar to run his errand.
  const chick = (x, y, up, c = GF) => pix(x, y, up ? ["g...g", "gg.gg", ".ggg.", "..g.."] : [".....", ".ggg.", "ggggg", "g.g.g"], { g: c });
  const snow = (k) => ["dots", SNOW, ...[[3, -6, 12, -3, 22, -7, 29, -2, 7, 2], [4, -3, 13, 0, 21, -4, 30, 1, 6, 5], [3, 0, 12, 3, 22, -1, 29, 4, 7, 8], [4, 3, 13, 6, 21, 2, 30, 7, 6, -7]][k]];

  // A bone cup round his raised left hand, so it reads against the dark collar.
  const CUPV = ["dots", BONE, 5, 6, 5, 9, 7, 6];
  UNIQUE[NAME] = {
    // Thinking: the bone hand at his jaw; the crown's flames light one after another like a thought
    // being counted out.
    think: { loop: true, frames: [
      P(RH(20, 11), { head: [0, 0], vfx: flames(1, 0, 0), ms: 260 }),
      P(RH(20, 11), { head: [0, -1], vfx: flames(1, 1, 0), ms: 260 }),
      P(RH(20, 11), { head: [0, -1], vfx: flames(1, 1, 1), ms: 260 }),
      P(RH(20, 11), { head: [0, -1], recolor: { F: GF2 }, glow: 1, vfx: flames(2, 2, 2), ms: 360 }),
      P(RH(20, 11), { head: [0, 0], blink: 1, ms: 160 }),
    ] },
    // Reading: a stone tablet floats over his palm; the runes on it light a line at a time.
    read: { loop: true, frames: [1, 2, 3, 1].map((line, k) => P(RH(29, 19), { head: [1, k === 3 ? 0 : 1], blink: k === 3 ? 1 : 0, vfx: tablet(line), lamp: { x: 30, y: 14, r: 8, c: GF }, ms: k === 3 ? 140 : 520 })) },
    // Asking: grey ash lifts off his shoulders and gathers over the crown into a "?".
    question: { loop: true, frames: [
      { vfx: [ash(4, 12, 20, 12, 6, 9)], ms: 160 },
      { head: [1, 0], vfx: [ash(7, 4, 18, 3, 9, 1, 16, -2)], ms: 160 },
      { head: [1, 0], vfx: [ash(12, -5, 13, -6, 14, -6, 15, -5, 14, -2)], ms: 160 },
      { head: [1, 1], recolor: { F: GF2 }, vfx: [["dots", GF, 13, -7, 14, -7, 15, -7, 15, -6, 14, -5], ["dots", GF2, 14, -3]], ms: 520 },
      { head: [1, 1], blink: 1, vfx: [["dots", GFD, 13, -7, 14, -7, 15, -7, 15, -6, 14, -5, 14, -3]], ms: 140 },
    ] },
    // Listening: his left hand goes up behind his skull, and the jar beats once for every sound.
    listen: { loop: true, frames: [
      P(LH(6, 7), { recolor: beat(GF2), glow: 1, vfx: [CUPV, ["arc", 34, 7, 5, 150, 210, GFD, 1]], ms: 220 }),
      P(LH(6, 7), { head: [1, 0], recolor: beat(GFD), vfx: [CUPV, ["arc", 34, 7, 5, 150, 210, GFD, 1], ["arc", 34, 7, 2, 155, 205, GF, 1]], ms: 220 }),
      P(LH(6, 7), { head: [1, 0], recolor: beat(GF2), glow: 1, vfx: [CUPV], ms: 220 }),
      P(LH(6, 7), { head: [1, 0], recolor: beat(GFD), vfx: [CUPV], ms: 360 }),
      P(LH(6, 7), { head: [1, 0], blink: 1, vfx: [CUPV], ms: 120 }),
    ] },
    // Speaking: his jaw clacks and each word comes out as a puff of frost.
    speak: { loop: true, frames: [
      { moves: [JAW], fx: [["talk", 21, -6, GF2]], vfx: [["dots", GF2, 27, 10]], ms: 140 },
      { fx: [["talk", 21, -6, GF]], ms: 120 },
      { moves: [JAW], fx: [["talk", 21, -6, GF2]], vfx: [["puff", 28, 10, 1]], ms: 140 },
      { fx: [["talk", 21, -6, GFD]], vfx: [["dots", GFD, 30, 8]], ms: 120 },
      { blink: 1, ms: 110 }, { ms: 300 },
    ] },
    // Swallowing: a stray soul drifts in and he takes it into the jar; the jar flares and his eyes
    // burn for a beat.
    swallow: { loop: false, frames: [
      { head: [1, 0], vfx: [["dots", GF, 31, 6, 32, 6, 31, 5], ["dots", GF2, 31, 6]], ms: 200 },
      { head: [1, 0], vfx: [["dots", GF, 25, 12, 26, 12, 25, 11], ["dots", GF2, 25, 12]], ms: 180 },
      { vfx: [["dots", GF, 17, 15, 18, 15], ["dots", GF2, 16, 16]], ms: 160 },
      { band: 1, recolor: { ...beat(GF2), e: GF2 }, glow: 1, vfx: [["ring", 13, 17, 3, 2, GF, false]], ms: 220 },
      { recolor: { ...beat(GF), e: GF2 }, glow: 1, ms: 200 },
      { blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Preening: he rubs the tarnish off his crown with the bone hand until it glints.
    preen: { loop: false, frames: [
      P(RH(17, 3), { head: [0, 1], ms: 180 }),
      P(RH(19, 3), { head: [0, 1], vfx: [ash(20, 1)], ms: 160 }),
      P(RH(17, 3), { head: [0, 1], vfx: [ash(9, 2)], ms: 160 }),
      P(RH(19, 3), { head: [0, 1], vfx: [ash(21, 0)], ms: 160 }),
      { recolor: { g: GOLD }, fx: [["star", 9, -6, "#fff6c8"]], ms: 200 },
      { fx: [["star", 18, -5, "#fff6c8"]], ms: 200 }, { blink: 1, ms: 140 }, { ms: 400 },
    ] },
    // Startled: his crown jumps off his skull and drops back on, its fire flaring.
    startle: { loop: false, frames: [
      { dy: -2, moves: [{ chars: "FGgnO", rows: [0, 4], dy: -3 }], recolor: { F: GF2, e: "#ffffff" }, glow: 1, vfx: flames(2, 3, 2), fx: [["bang", 24, -7, GF]], ms: 120 },
      { dy: -1, moves: [{ chars: "FGgnO", rows: [0, 4], dy: -2 }], recolor: { F: GF2 }, glow: 1, fx: [["bang", 24, -7, GF]], ms: 120 },
      { moves: [{ chars: "FGgnO", rows: [0, 4], dy: 0, dx: 1 }], recolor: { F: GF }, fx: [["bang", 24, -7, GF]], ms: 300 },
      { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Basking: no sun for him; he holds his palm up to the falling snow and lets it settle.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => P(RH(25, 12), { head: [0, -1], blink: 1, recolor: beat(GFD), vfx: [snow(k), ["dots", SNOW, 24, 11 - (k > 1 ? 1 : 0)]], ms: 500 })) },
    // Threatening: the crown's fire towers over him as a great crown, his eyes blaze, he reaches with
    // the claw and frost spikes break out of the ground in front of him.
    threat: { loop: true, frames: [
      P(RH(27, 12, CLAW_FWD), { recolor: { F: GF2, e: "#ffffff", ...beat(GF2) }, glow: 1, vfx: [...pix(8, -8, ["g...g...g", "gg.ggg.gg", "ggggggggg"], { g: GFD }), ...pix(27, 32, ["..g..", ".gg.g", "gggg."], { g: GF })], ms: 360 }),
      P(RH(27, 12, CLAW_FWD), { dx: 1, recolor: { F: GF2, e: "#ffffff", ...beat(GF2) }, glow: 1, vfx: [...pix(8, -8, ["g...g...g", "gg.ggg.gg", "ggggggggg"], { g: GF }), ...pix(27, 30, ["..g..", "..g.g", ".gg.g", "ggggg", "ggggg"], { g: GF2 })], fx: [["vein", 21, -6, GF]], ms: 90 }),
      P(RH(27, 12, CLAW_FWD), { dx: -1, recolor: { F: GF2, e: "#ffffff", ...beat(GF2) }, glow: 1, vfx: [...pix(8, -8, ["g...g...g", "gg.ggg.gg", "ggggggggg"], { g: GF }), ...pix(27, 30, ["..g..", "..g.g", ".gg.g", "ggggg", "ggggg"], { g: GF2 })], fx: [["vein", 21, -6, GF]], ms: 90 }),
      P(RH(27, 12, CLAW_FWD), { recolor: { F: GF2, e: GF2, ...beat(GF) }, glow: 1, vfx: [...pix(8, -8, ["g...g...g", "gg.ggg.gg", "ggggggggg"], { g: GFD }), ...pix(27, 31, ["..g.g", ".gg.g", "ggggg", "ggggg"], { g: GF })], ms: 320 }),
    ] },
    // Gaping: the jaw falls open and what comes out is grey ash, not breath.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 300 },
      { head: [0, -1], blink: 1, moves: [JAW], ms: 240 },
      { head: [0, -1], blink: 1, moves: [JAW], vfx: [["puff", 26, 11, 2], ash(28, 9, 29, 12)], ms: 320 },
      { head: [0, -1], moves: [JAW], vfx: [ash(29, 7, 31, 10, 30, 13)], ms: 260 },
      { vfx: [["dots", ASHD, 31, 4, 32, 8]], ms: 200 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Taking off: he rises without moving his feet, the crown's fire climbing and the cape hanging,
    // ash falling off his hem; at the top he burns into the red-headed vulture (transform.js).
    fly: { loop: true, frames: [
      { recolor: { F: GF2 }, vfx: flames(1, 2, 1), ms: 180 },
      { dy: -1, recolor: { F: GF2, ...beat(GF2) }, glow: 1, vfx: [...flames(2, 3, 2), ash(6, 36, 16, 36)], ms: 140 },
      { dy: -3, recolor: { F: GF2, ...beat(GF2) }, glow: 1, vfx: [...flames(2, 3, 2), ash(5, 37, 12, 38, 18, 37)], ms: 140 },
      { dy: -5, recolor: { F: GF2 }, glow: 1, vfx: [...flames(3, 3, 3), ash(7, 39, 15, 40)], ms: 160 },
      { dy: -6, recolor: { F: GF2 }, glow: 1, vfx: [...flames(3, 4, 3), ["dots", ASHD, 9, 41, 14, 42]], ms: 180 },
    ] },
    // Editing: he writes with a fingertip in the air and the line freezes behind it into ice.
    edit: { loop: true, frames: [
      P(RH(26, 4), { head: [1, 0], vfx: [["dots", GF2, 28, 3]], ms: 150 }),
      P(RH(28, 1), { head: [1, 0], vfx: [["trail", 28, 3, 30, 0, GF], ["dots", GF2, 30, 0]], ms: 150 }),
      P(RH(30, 4), { head: [1, 0], vfx: [["trail", 28, 3, 30, 0, GF], ["trail", 30, 0, 32, 3, GF], ["dots", GF2, 32, 3]], ms: 150 }),
      P(RH(27, 8), { head: [1, 0], recolor: beat(GF2), glow: 1, vfx: [["trail", 28, 3, 30, 0, GF2], ["trail", 30, 0, 32, 3, GF2], ["dots", GF2, 29, -1, 31, -1, 33, 2, 27, 2]], ms: 220 }),
      { head: [1, 0], vfx: [["trail", 28, 3, 30, 0, GFD], ["trail", 30, 0, 32, 3, GFD]], ms: 260 },
    ] },
    // Planning: a small board floats before him and he moves his crown piece across it, square by
    // square, to the far corner.
    plan: { loop: true, frames: [
      P(RH(25, 10), { head: [1, 1], vfx: board(0, 2), ms: 300 }),
      P(RH(26, 10), { head: [1, 1], vfx: board(2, 1), ms: 260 }),
      P(RH(28, 10), { head: [1, 1], vfx: board(4, 1), ms: 260 }),
      P(RH(30, 10), { head: [1, 1], recolor: { F: GF2 }, vfx: board(7, 0, GF2), ms: 420 }),
      P(RH(30, 10), { head: [1, 1], blink: 1, vfx: board(7, 0), ms: 140 }),
    ] },
    // A helper: the jar opens and a soul climbs out of it as a little ghost vulture; it flaps off to
    // do his bidding.
    subagent: { loop: true, frames: [
      { recolor: beat(GF2), glow: 1, ms: 200 },
      { recolor: beat(GF2), glow: 1, vfx: [["dots", GF, 13, 14, 13, 13], ["dots", GF2, 13, 12]], ms: 140 },
      { head: [1, 1], recolor: beat(GF), vfx: chick(16, 12, false), ms: 160 },
      { head: [1, 1], vfx: chick(22, 12, true), ms: 140 },
      { head: [1, 0], vfx: chick(27, 8, false), ms: 140 },
      { head: [1, 0], vfx: chick(29, 2, true, GFD), ms: 140 },
      { head: [1, 0], vfx: [["dots", GFX, 33, -1, 32, 0]], ms: 160 },
      { blink: 1, recolor: beat(GFD), ms: 300 },
    ] },
    // The web: he tears open a rift in the air and leans to look through it at far stars; it closes.
    web: { loop: true, frames: [
      P(RH(29, 1), { head: [1, 0], vfx: [["dots", GF2, 30, 5, 30, 6]], ms: 160 }),
      P(RH(29, 1), { head: [1, 0], vfx: [["ring", 30, 8, 2, 4, GF, false]], ms: 140 }),
      { head: [2, 0], recolor: { e: GF2 }, glow: 1, vfx: [["ring", 30, 8, 3, 5, GF, false], ["dots", INK, 30, 5, 30, 11, 29, 8, 31, 8], ["dots", "#ffffff", 30, 6, 29, 9, 31, 10]], ms: 320 },
      { head: [2, 0], recolor: { e: GF2 }, glow: 1, vfx: [["ring", 30, 8, 3, 5, GF, false], ["dots", INK, 30, 5, 30, 11, 29, 8, 31, 8], ["dots", "#ffffff", 29, 6, 31, 7, 30, 10]], fx: [["star", 33, 1, GF2]], ms: 320 },
      { head: [1, 0], vfx: [["ring", 30, 8, 2, 3, GFD, false]], ms: 140 },
      { head: [1, 0], vfx: [["dots", GFD, 30, 7, 30, 9]], ms: 120 },
      { blink: 1, ms: 260 },
    ] },
  };

  // The clips the island gained last, his own as well.
  const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff", GREEN = "#7ad86a", ICE = "#bfeee6";
  const CROWN = { chars: "FGgnO", rows: [0, 4] };
  // His court, small and dead: a bone hound that lies at his feet, a skeleton herald with a horn,
  // and a candelabra that floats at his shoulder and lights itself.
  const hound = (x, f) => pix(x, 26, [
    "..........BB....", ".........bbbb...", "........bb" + (f % 4 === 3 ? "k" : "g") + "bbbb.", "........bbbbbBBb",
    f % 2 ? "T.......bbbb...." : ".T......bbbb....", f % 2 ? ".T.bbbbbbbb....." : "..TbbbbbbbB.....", "..bBbBbBbBb.....", "..bbbbbbbbb.....", "..bb.b...bb.b...",
  ], { b: BONE, B: BONED, g: GF, k: INK, T: BONED });
  const herald = (x, f) => { const blow = f % 4 === 2; return pix(x, 21, [
    "..bbb....", blow ? ".bbgbbbHH" : ".bbgbb...", blow ? "..bbb.hHH" : "..bbb....", blow ? "...b..h.." : "...b.....", ".PPPPP...",
    blow ? "PPnPPPh.." : "PPnPPP...", blow ? "PPPnPP..." : "PPPnPh...", blow ? ".PPPPP..." : ".PPPPPH..", blow ? ".PnPPP..." : ".PnPPHH..", ".PPPPP...",
    "..b.b....", "..b.b....", f % 2 ? ".bb.bb..." : "..b.b....", f % 2 ? "........." : ".bb.bb...",
  ], { b: BONE, g: GF, P: PLUM, n: GOLDD, h: BONE, H: GOLD }); };
  const candelabra = (f) => { const y = 4 + [0, -1, 0, 1][f % 4], a = f % 2 ? "G" : "g", b = f % 2 ? "g" : "G"; return pix(32, y, [
    `${a}...${b}...${a}`, `${b}...${a}...${b}`, "c...c...c", "c...c...c", "oo.oco.oo", ".ooooooo.", "....o....", "...ooo...",
  ], { g: GF, G: GF2, c: BONE, o: GOLDD }); };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => ({
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0, recolor: f === 6 ? beat(GF2) : {}, glow: f === 6 ? 1 : 0,
    vfx: [...hound(27, f), ...(n >= 2 ? herald(45 + (f % 4 === 1 ? 1 : 0), f) : []), ...(n === 3 ? candelabra(f) : [])],
    lamp: n === 3 ? { x: 36, y: 4, r: 12, c: GF } : undefined,
    fx: n >= 2 && f % 4 === 2 ? [["note", 54, 17, GOLD]] : [], ms: 260 })) });
  // The candle he keeps time by: it stands on a little skull and burns down over `k`.
  const candle = (k) => { const h = 6 - k, x = 26; return pix(x, 35 - 2 - h - 4, [
    "...g...", "..gGg..", ...Array(h).fill("..ccc.."), "bbbbbbb", "bkbbbkb", "bbbbbbb", ".b.b.b.",
  ], { g: k % 2 ? GF : GFD, G: GF2, c: BONE, b: BONED, k: INK }); };
  // A block of ice round all of him, its edge pale and its corners glinting.
  const iceBlock = (k) => {
    const d = [];
    for (let x = 1; x <= 25; x++) d.push(x, -3, x, 35);
    for (let y = -2; y <= 34; y++) d.push(1, y, 25, y);
    return [["dots", ICE, ...d], ["dots", "#ffffff", 2, -2, 3, -2, 2, -1, 24, 33, 23, 34], ["dots", GF2, ...[[5, 6, 6, 5, 20, 20, 21, 19], [6, 8, 7, 7, 19, 24, 20, 23]][k % 2]]];
  };
  const sirens = (k) => [["dots", k % 2 ? SIREN : COP, 0, -6, 1, -6, 0, -5, 1, -5], ["dots", k % 2 ? COP : SIREN, 28, -7, 29, -7, 28, -6, 29, -6]];
  // A wall of ice that grows out of the ground in front of him, `n` steps tall.
  const iceWall = (n) => pix(29, 35 - n, [".g.g", "gGgg", "gggG", "Gggg", "ggGg", "gggg", "gGgg", "gggg", "ggGg", "Gggg", "gggg", "gGgg"].slice(0, n), { g: GF, G: GF2 });

  Object.assign(UNIQUE[NAME], {
    // Dancing: a slow court dance with a ghost partner, a lady of ghost-fire who circles him; he
    // steps, bows to her and sweeps the bone hand round, and the crown's flames lean with him.
    dance: { loop: true, frames: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const a = (k / 8) * Math.PI * 2, px = Math.round(13 + Math.cos(a) * 15), py = 18 + Math.round(Math.sin(a) * 3);
      const side = k % 4 < 2 ? 1 : -1, bow = k === 3 || k === 7;
      return P(bow ? RH(24, 17) : k % 2 ? RH(27, 12, CLAW_FWD) : RH(27, 2), {
        dx: side, head: [side > 0 ? 1 : 0, bow ? 2 : 0], band: bow ? 1 : 0, recolor: k % 2 ? beat(GF2) : beat(GFD), glow: k % 2,
        vfx: [...chick(px - 2, py - 10, k % 2 === 0, Math.sin(a) > 0 ? GF : GFD), ["dots", Math.sin(a) > 0 ? GF : GFD, px - 1, py - 6, px, py - 5, px + 1, py - 6, px, py - 4],
          ...flames(side > 0 ? 1 : 2, 2, side > 0 ? 2 : 1, GF)],
        fx: k % 4 === 0 ? [["note", 4, -6, GF]] : [], ms: 200 });
    }) },
    // Context nearly full: too many souls for one jar. They crowd out of it and onto his crown, more
    // each beat, the jar burns white, and he bows under their weight.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => ({ head: [0, n > 1 ? 1 : 0], dy: n > 2 ? 1 : 0, band: n > 1 ? 1 : 0,
      recolor: { ...beat(n % 2 ? GF2 : GF), F: n > 1 ? GFD : GF2 }, glow: 1,
      vfx: [...[[8, -5], [15, -6], [3, 1], [20, -3]].slice(0, n + 1).flatMap(([x, y], i) => chick(x, y + (n > 2 ? 1 : 0), i % 2 === 0, i % 2 ? GFD : GF)),
        ["dots", GF2, 13, 14 - n, 14, 13 - n]],
      fx: n === 3 ? [["drop", 22, 2, GF]] : [], ms: n === 3 ? 520 : 380 })) },
    // A tool failed and the job goes on: he treads on his hem, the crown slips down over one eye; he
    // pushes it back up with the bone hand, and shakes the ash off his sleeve.
    stumble: { loop: false, frames: [
      { lean: 1, dx: 1, head: [1, 1], moves: [{ ...CROWN, dy: 1, dx: 1 }], recolor: { e: "#ffffff" }, vfx: [ash(3, 35, 6, 34)], fx: [["bang", 15, -7, GF]], ms: 130 },
      { lean: 2, dx: 2, head: [2, 2], moves: [{ ...CROWN, dy: 2, dx: 2 }], vfx: [["puff", 5, 34, 1], ash(8, 33)], ms: 180 },
      { lean: 1, dx: 1, head: [1, 1], moves: [{ ...CROWN, dy: 2, dx: 2 }], ms: 260 },
      P(RH(19, 2), { head: [0, 1], moves: [{ ...CROWN, dy: 1, dx: 1 }], ms: 200 }),
      P(RH(18, 1), { head: [0, 0], blink: 1, ms: 180 }),
      P(RH(24, 15), { vfx: [ash(25, 18, 27, 21, 24, 23)], ms: 220 }), { ms: 400 },
    ] },
    // Before he sleeps: the jaw drops in a long yawn, his breath comes out as frost, and the crown's
    // fire sinks with it.
    yawn: { loop: false, frames: [
      { recolor: { F: GF }, vfx: flames(1, 2, 1, GF), ms: 360 },
      { head: [0, -1], moves: [JAW], blink: 1, vfx: [["puff", 28, 11, 1], ["dots", SNOW, 30, 9, 31, 11], ...flames(1, 1, 1, GFD)], ms: 520 },
      { head: [0, -1], moves: [JAW], blink: 1, recolor: { F: GFD }, vfx: [["puff", 30, 9, 2], ["dots", SNOW, 33, 7, 32, 11]], ms: 460 },
      { head: [0, 2], band: 1, blink: 1, recolor: { F: GFX, ...beat(GFD) }, ms: 900 },
    ] },
    // The user stopped him: he raises the bone palm, flat; the crown's fire goes out in smoke and a
    // wall of ice grows out of the ground in front of him.
    stopped: { loop: false, frames: [
      P(RH(26, 4), { recolor: { F: GF2 }, glow: 1, vfx: iceWall(3), ms: 140 }),
      P(RH(26, 4), { recolor: OUT, vfx: [...iceWall(7), ["puff", 10, -2, 1], ["puff", 18, -2, 1]], ms: 180 }),
      P(RH(26, 4), { recolor: { ...OUT, ...beat(GFD) }, vfx: [...iceWall(12), ["puff", 14, -4, 1]], ms: 700 }),
      P(RH(26, 4), { recolor: { ...OUT, ...beat(GFD) }, blink: 1, vfx: iceWall(12), ms: 160 }),
      { head: [0, 1], recolor: { ...OUT, ...beat(GFD) }, vfx: iceWall(12), ms: 700 },
    ] },
    // Out of turns until the plan resets: he sets a candle on a little skull at his feet and watches
    // it burn down, the jar beating slow, the crown at embers.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ head: [1, 1], blink: k === 4 ? 1 : 0, recolor: { F: k % 3 === 0 ? GF : GFD, ...beat(k === 0 ? GF2 : GFD) },
      vfx: candle(k), lamp: { x: 29, y: 22, r: 8, c: GF }, fx: k === 2 ? [["zs", 22, -5, ASH]] : [], ms: 440 })) },
    // The checks passed: his crown's three flames shoot up and burst like fireworks, the claw goes up,
    // and snow falls bright over him.
    celebrate: { loop: false, frames: [0, 1, 2, 3, 4].map((k) => P(RH(k % 2 ? 27 : 25, 2), { dy: k % 2 ? -1 : 0, head: [1, -1],
      recolor: { F: GF2, e: "#ffffff", ...beat(GF2) }, glow: 1,
      vfx: [...flames(3, 4, 3), ["burst", [14, 6, 22, 10, 18][k], -4 - (k % 2), 2 + (k % 3), k % 2 ? GF : GF2], snow(k % 4)],
      fx: k === 2 ? [["star", 4, -6, GREEN], ["note", 22, -6, GF]] : [], ms: 210 })).concat([{ ms: 400 }]) },
    // The checks failed: sirens. He draws himself up, perfectly still, and the frost takes him into a
    // block of ice: only a statue here.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ head: [0, -1], blink: k !== 3, recolor: { ...OUT, ...beat(GFX), e: GFD },
      vfx: [...iceBlock(k), ...sirens(k)], fx: k ? [] : [["bang", 14, -7, SIREN]], ms: 200 })) },
    // An answer about to run out of time: the jar races, his eyes go amber, and he drums the bone
    // fingers on the air, fast.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => P(RH(26, k % 2 ? 13 : 12, CLAW_FWD), { head: [1, 0], recolor: { e: AMBER, ...beat(k % 2 ? GF2 : GFD), F: k % 2 ? AMBER : GF }, glow: k % 2,
      fx: k < 2 ? [["bang", 15, -7, AMBER]] : [["drop", 9, 6, GF]], ms: 140 })) },
    // His court: the hound, then the herald, then the candelabra.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  });
  // Sleep: he does not sleep, he goes cold. The skull bows, the crown's fire sinks to embers, frost
  // creeps up his hem, and the jar beats slow, once in a long while; what rises from him is ash.
  const frost = (n) => ["dots", ICE, ...[[3, 34, 9, 34, 16, 34, 22, 34], [4, 33, 10, 33, 15, 33, 21, 33, 3, 31], [5, 31, 11, 32, 17, 32, 21, 30, 6, 29]].slice(0, n).flat()];
  SLEEP[NAME] = [
    { head: [0, 2], band: 1, blink: 1, recolor: { F: GFD, G: GFD, ...beat(GFD) }, vfx: [frost(1)], fx: [["zs", 19, -3, ASH]], ms: 1200 },
    { head: [0, 2], band: 1, blink: 1, recolor: { F: GFX, G: GFD, ...beat(GFD) }, vfx: [frost(2)], fx: [["zs", 19, -3, ASH], ["z", 22, -7, ASHD]], ms: 1200 },
    { head: [0, 2], band: 1, blink: 1, recolor: { F: GFX, G: GFD, ...beat(GF) }, glow: 1, vfx: [frost(3)], fx: [["z", 22, -7, ASHD]], ms: 500 },
    { head: [0, 2], band: 1, blink: 1, recolor: { F: GFX, G: GFD, ...beat(GFD) }, vfx: [frost(3), ash(14, -3, 17, -5)], ms: 1300 },
    { head: [0, 2], blink: 1, recolor: { F: GFD, G: GFD, ...beat(GFD) }, vfx: [frost(2)], ms: 700 },
  ];

  // His bird in the flight: the red-headed vulture, its wings edged in ghost-fire, a crown of three
  // flames on the skull, ash falling behind.
  BIRDS[NAME] = {
    id: "sarcogyps", edge: [GFD], essence: [GF, GFD], trail: [ASH, ASHD, GFD],
    colours: () => ({}),
    marks: () => {},
    aura: (nx, ny, w, f) => [["dots", ASH, ...scatter(nx, ny + 3, w / 2, 7, 5, f % 5)], ["dots", GFD, ...scatter(nx, ny + 2, w / 2 - 2, 5, 4, 40 + (f % 5))]],
  };
  HEADS[NAME] = { rows: [
    "..F.F.F..", "..ggggg..", ".ooooooo.", ".oookeoBb", ".ooooooBb", "...qHq...",
  ], pal: { F: GF, g: GOLDD, o: BONE, k: INK, e: GF, B: BONE, b: BONED, q: "#b84a4a", H: "#b84a4a" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
