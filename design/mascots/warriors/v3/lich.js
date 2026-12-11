// Era III. The Ashen Lich's own clips: a skull-faced king whose heart beats in a jar on his chest.
// Where the Necromancer works through his staff and the dead, the Lich works through himself: the
// crown's three flames, the jar, the bone hand, frost and ash. He is a cold, proud king: he goes cold
// instead of sleeping, waits on a candle, turns to a statue of ice for the sirens, and keeps a small
// dead court (a bone hound at his feet, a skeleton herald with a horn, a candelabra that lights itself).
{
  const NAME = "Ashen Lich";
  const GF = "#6af0c8", GF2 = "#d2fff2", GFD = "#24a088", GFX = "#145a50";
  const BONE = "#d4ccb4", BONED = "#8e8268", ASH = "#6e6a74", ASHD = "#46424c", INK = "#0c080e", SNOW = "#a8b4b6";
  const GOLD = "#a8904a", GOLDD = "#7e6630", PLUM = "#55285e", PLUMD = "#3a1c42", STONE = "#6e6a74", STONED = "#4a4650";

  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // His right hand, all bone: the drawn one leaves and a claw is drawn at (x, y) on a sleeved arm.
  const CLAW_UP = ["b.b.b", "bbbbb", ".bbb."], CLAW_FWD = ["bbb.", "bbbb", "bbb.", "b.b."];
  const RH = (x, y, rows = CLAW_UP) => ({
    drop: { chars: "hO", rows: [15, 19], cols: [21, 27] },
    draw: [["sleeve", 20, 15, x + 1, y + rows.length - 1, "lichR", null, 1]],
    vfx: pix(x - 1, y - 1, rows, { b: BONE }),
  });
  // His left hand, raised out of the cape to the side of his skull.
  const LH = (x, y) => ({ drop: { chars: "hHO", rows: [18, 22], cols: [2, 5] }, draw: [["sleeve", 5, 15, x, y, "lichR", null, 1], ["hand", x, y, "bone"]] });
  // Turned to you ("front"): his hands leave his sides and are drawn on sleeves from his shoulders;
  // r and l are [x, y, claw], null leaves that hand at his side.
  const F = { side: "front" };
  const FH = (r, l, dy = 0) => ({ side: "front",
    drop: [...(r ? [{ chars: "hHO", rows: [19, 22], cols: [23, 26] }] : []), ...(l ? [{ chars: "hHO", rows: [19, 22], cols: [2, 5] }] : [])],
    draw: [...(r ? [["sleeve", 22, 15, r[0] + 1, r[1] + 1, "lichR", null, 1]] : []), ...(l ? [["sleeve", 7, 15, l[0] + 1, l[1] + 1, "lichR", null, 1]] : [])],
    vfx: [...(r ? pix(r[0] - 1, r[1] - 1 + dy, r[2] ?? CLAW_UP, { b: BONE }) : []), ...(l ? pix(l[0] - 1, l[1] - 1 + dy, l[2] ?? CLAW_UP, { b: BONE }) : [])] });
  // Turned to you, his crown points stand at 10, 15 and 20.
  const flamesF = (h0, h1, h2, c = GF2) => [0, 1, 2].flatMap((n) => { const h = [h0, h1, h2][n], x = 10 + n * 5; return h > 0 ? [["dots", c, ...Array.from({ length: h }, (_, i) => [x, -1 - i]).flat()]] : []; });
  const JAWF = { chars: "vK", rows: [11, 12], cols: [13, 17], dy: 1 };
  // The jar's beat and the crown's fire.
  const beat = (c) => ({ P: c, p: c === GF2 ? GF : GFD });
  const OUT = { F: ASHD, G: ASHD };
  const flames = (h0, h1, h2, c = GF2) => [0, 1, 2].flatMap((n) => { const h = [h0, h1, h2][n], x = 11 + n * 4; return h > 0 ? [["dots", c, ...Array.from({ length: h }, (_, i) => [x, -1 - i]).flat()]] : []; });
  const ash = (...xy) => ["dots", ASH, ...xy];
  // The lower half of his beak, dropped a pixel: his jaw open.
  const JAW = { chars: "vK", rows: [10, 10], cols: [20, 29], dy: 1 };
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
  const crownLamp = { x: 15, y: -3, r: 8, c: GF };
  APPROVAL[NAME] = [
    { ...F, head: [0, 1], recolor: { F: GFD, ...beat(GFD) }, ms: 120 },
    { ...F, recolor: { F: GF2, e: GF2 }, glow: 1, vfx: flamesF(1, 4, 1), ms: 110 },
    { ...F, recolor: { F: GF2, e: "#ffffff", ...beat(GF2) }, glow: 1, vfx: [BANG(-8, GF), ...flamesF(1, 0, 1)], lamp: crownLamp, ms: 280 },
    { ...F, recolor: { F: GF2, e: GF2, ...beat(GFD) }, glow: 1, vfx: [BANG(-8, GF2)], lamp: crownLamp, ms: 280 },
    { ...F, recolor: { F: GF2, ...beat(GF2) }, glow: 1, vfx: [BANG(-8, GF)], lamp: crownLamp, ms: 260 },
    { ...F, blink: 1, vfx: [BANG(-8, GFD)], ms: 140 },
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
    P(FH([24, 14], null), { recolor: beat(GFD), ms: 220 }),
    P(FH([25, 7], null), { recolor: { F: GF2 }, vfx: flamesF(1, 2, 1), ms: 260 }),
    P(FH([26, 4], null), { recolor: { F: GF2, e: "#ffffff", ...beat(GF2) }, glow: 1, vfx: [...flamesF(2, 3, 2), ["puff", 15, 14, 1]], lamp: crownLamp, ms: 480 }),
    P(FH([26, 4], null), { recolor: { F: GF2 }, vfx: [...flamesF(1, 2, 1), ["dots", SNOW, 14, 16, 17, 17]], ms: 260 }),
    P(FH([25, 7], null), { blink: 1, vfx: flamesF(1, 1, 1, GF), ms: 200 }),
    { ...F, ms: 400 },
  ];

  // The tablet he reads: grey stone, a line of runes lit at a time.
  const tablet = (line) => pix(27, 12, ["ssssss", "sllls.", "s.lll.", "slll.s", "ssssss"].map((r, y) => (y === line ? r.replace(/l/g, "g") : r)), { s: STONE, l: STONED, g: GF, ".": null });
  // The small board he plans on, and the crown piece he moves across it.
  const board = (px, py, c = GF) => [...pix(24, 16, ["abababab", "babababa", "abababab"], { a: PLUM, b: GOLDD }), ["dots", c, 24 + px, 15 + py, 24 + px, 14 + py], ["dots", GF2, 24 + px, 13 + py]];
  // A soul out of his jar: a small skull of ghost-fire, mouth open, its tail of fire flickering.
  const chick = (x, y, up, c = GF) => pix(x, y, [".ggg.", "gkgkg", ".gkg.", up ? ".g.g." : "..g.."], { g: c, k: INK });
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
      { ...F, vfx: [ash(5, 13, 24, 13, 7, 10)], ms: 160 },
      { ...F, head: [1, 0], vfx: [ash(8, 5, 21, 4, 10, 2, 19, -1)], ms: 160 },
      { ...F, head: [1, 0], vfx: [ash(14, -6, 15, -7, 16, -7, 17, -6, 16, -3)], ms: 160 },
      P(FH([17, 11, CLAW_FWD], null), { head: [1, 1], recolor: { F: GF2 }, vfx: [["dots", GF, 14, -8, 15, -8, 16, -8, 16, -7, 15, -6], ["dots", GF2, 15, -4]], ms: 520 }),
      P(FH([17, 11, CLAW_FWD], null), { head: [-1, 1], vfx: [["dots", GF, 14, -8, 15, -8, 16, -8, 16, -7, 15, -6], ["dots", GF2, 15, -4]], ms: 360 }),
      P(FH([17, 11, CLAW_FWD], null), { head: [-1, 1], blink: 1, vfx: [["dots", GFD, 14, -8, 15, -8, 16, -8, 16, -7, 15, -6, 15, -4]], ms: 140 }),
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
      { ...F, moves: [JAWF], vfx: [["dots", GF2, 15, 14]], ms: 140 },
      { ...F, vfx: [["puff", 15, 15, 1]], ms: 120 },
      { ...F, moves: [JAWF], recolor: beat(GF2), vfx: [["dots", GF2, 14, 14, 16, 15]], ms: 140 },
      { ...F, vfx: [["puff", 16, 16, 1], ["dots", SNOW, 13, 17]], ms: 120 },
      { ...F, blink: 1, ms: 110 }, { ...F, ms: 300 },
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
      { recolor: { g: GOLD, j: "#fff6c8", n: GOLDD }, vfx: [["dots", "#c8b060", 11, 2, 12, 2]], ms: 200 },
      { vfx: [["dots", "#c8b060", 17, 2, 18, 2]], ms: 200 }, { blink: 1, ms: 140 }, { ms: 400 },
    ] },
    // Startled: his crown jumps off his skull and drops back on, its fire flaring.
    startle: { loop: false, frames: [
      { dy: -2, moves: [{ chars: "FGjgnNO", rows: [0, 4], dy: -3 }], recolor: { F: GF2, e: "#ffffff" }, glow: 1, vfx: flames(2, 3, 2), fx: [["bang", 24, -7, GF]], ms: 120 },
      { dy: -1, moves: [{ chars: "FGjgnNO", rows: [0, 4], dy: -2 }], recolor: { F: GF2 }, glow: 1, fx: [["bang", 24, -7, GF]], ms: 120 },
      { moves: [{ chars: "FGjgnNO", rows: [0, 4], dy: 0, dx: 1 }], recolor: { F: GF }, fx: [["bang", 24, -7, GF]], ms: 300 },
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
  const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff", ICE = "#bfeee6";
  const CROWN = { chars: "FGjgnNO", rows: [0, 4] };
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
    vfx2: null, ms: 260 })) });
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
  // Turned to you, a wall of ice grows out of the ground between you and him, `n` rows tall: clear
  // enough to see him through it, its crown of spikes pale.
  const iceFront = (n) => { const top = 35 - n + 1, body = [], lit = [], edge = [], crack = [];
    // Blocks of ice of different widths, each lit on its upper-left edge, cracks between them.
    const cuts = [2, 7, 11, 16, 20, 24, 28];
    for (let y = top; y <= 35; y++) for (let x = 2; x <= 27; x++) {
      const i = cuts.findIndex((c, j) => x >= c && x < cuts[j + 1]), x0 = cuts[i], spike = (i * 3) % 4;
      if (y < top + spike % 3) continue;
      if (x === x0 && y > top + 1) crack.push(x, y); else if (y === top + spike % 3) edge.push(x, y); else if (x === x0 + 1) lit.push(x, y); else body.push(x, y);
    }
    return [["dots", GFX, ...body], ["dots", GF, ...lit], ["dots", GF2, ...edge], ["dots", "#0c2a26", ...crack]]; };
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
        ms: 200 });
    }) },
    // Context nearly full: too many souls for one jar. They crowd out of it and onto his crown, more
    // each beat, the jar burns white, and he bows under their weight.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => ({ ...F, head: [0, n > 1 ? 1 : 0], dy: n > 2 ? 1 : 0,
      recolor: { ...beat(n % 2 ? GF2 : GF), F: n > 1 ? GFD : GF2 }, glow: 1,
      vfx: [...[[9, -5], [16, -6], [3, 2], [22, -3]].slice(0, n + 1).flatMap(([x, y], i) => chick(x, y + (n > 2 ? 1 : 0), i % 2 === 0, i % 2 ? GFD : GF)),
        ["dots", GF2, 14, 14 - n, 15, 13 - n]],
      fx: n === 3 ? [["drop", 22, 2, GF]] : [], ms: n === 3 ? 520 : 380 })) },    // A tool failed and the job goes on: he treads on his hem, the crown slips down over one eye; he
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
      P(FH([24, 11, CLAW_UP], null), { recolor: { F: GF2 }, glow: 1, vfx: iceFront(3), ms: 140 }),
      P(FH([24, 9, CLAW_UP], null), { recolor: OUT, vfx: [...iceFront(8), ["puff", 10, -2, 1], ["puff", 20, -2, 1]], ms: 180 }),
      P(FH([24, 9, CLAW_UP], null), { recolor: { ...OUT, ...beat(GFD) }, vfx: [...iceFront(14), ["puff", 15, -4, 1]], ms: 700 }),
      P(FH([24, 9, CLAW_UP], null), { recolor: { ...OUT, ...beat(GFD) }, blink: 1, vfx: iceFront(14), ms: 160 }),
      { ...F, head: [0, 1], recolor: { ...OUT, ...beat(GFD) }, vfx: iceFront(14), ms: 700 },
    ] },

    // Out of turns until the plan resets: he sets a candle on a little skull at his feet and watches
    // it burn down, the jar beating slow, the crown at embers.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ head: [1, 1], blink: k === 4 ? 1 : 0, recolor: { F: k % 3 === 0 ? GF : GFD, ...beat(k === 0 ? GF2 : GFD) },
      vfx: candle(k), lamp: { x: 29, y: 22, r: 8, c: GF }, fx: k === 2 ? [["zs", 22, -5, ASH]] : [], ms: 440 })) },
    // The checks passed: his crown's three flames shoot up and burst like fireworks, the claw goes up,
    // and snow falls bright over him.
    celebrate: { loop: false, frames: [0, 1, 2, 3, 4].map((k) => P(FH([26, k % 2 ? 1 : 3], [3, k % 2 ? 1 : 3], k % 2 ? -1 : 0), { dy: k % 2 ? -1 : 0,
      recolor: { F: GF2, e: "#ffffff", ...beat(GF2) }, glow: 1,
      vfx: [...flamesF(3, 4, 3), ["ring", 15, 16, 3 + k, 2 + k, k % 2 ? GF : GFD, true],
        ...[[6, 8], [21, 6], [10, -2], [18, -4]].slice(0, k + 1).flatMap(([x, y], i) => chick(x, y - k * 2, (k + i) % 2 === 0, i % 2 ? GFD : GF)),
        ash(3 + k, 20 + k * 2, 26 - k, 18 + k * 3)],
      fx: k === 2 ? [["bang", 15, -8, GF]] : [], ms: 230 })).concat([{ ...F, ms: 400 }]) },    // The checks failed: sirens. He draws himself up, perfectly still, and the frost takes him into a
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
    "..F.F.F..", ".jgggggn.", ".iiooooou", ".iookeuBb", ".Rqouu.vK", "...qQq...",
  ], pal: { F: GF, j: "#f0d888", g: "#c8a448", n: "#8a6a28", i: "#f6f0de", o: "#d8ceb2", u: "#a89c7e", k: INK, e: GF, B: "#ece2c8", b: "#b4a888", v: "#7e7258", K: "#2a2420", R: "#e86a58", q: "#c0463e", Q: "#7e2a2a" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
