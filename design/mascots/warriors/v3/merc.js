// Era IV. The Brass Mercenary's own clips: a bounty hunter. He is all business: goggles, shells,
// coin and lists of names. His double-barrel lives on his shoulder and comes down only to be used.
{
  const NAME = "Brass Mercenary";
  const { BRASS, BRASS2, FLASH, WHITE, SMOKE, SMOKE2, RED, GOLD, INK, P, flash, shell, smoke, coins, hand, bang } = GK;
  const LENS = "#5a8aa0", LENS2 = "#cfe8f4", PAPER = "#d8ccaa", PAPERD = "#9a8c68", SAND = "#c8a46a", MAPC = "#c8b080";

  // The double-barrel (and the hand on it) leaves the drawing and is drawn at a hand, turned.
  WEAPONS[NAME] = { name: "double-barrel", chars: "mnHo", cols: [20, 25], pivot: [22.5, 14], angle: -90 };
  const ST = (hx, hy, ang) => ({ drop: { chars: "mnHo", cols: [20, 25] }, draw: held([19, 11], "yak", hx, hy, ang, "leather") });
  const LEVEL = (dx = 0) => ST(15 + dx, 14, 0);
  const LH = (x, y) => hand(6, 12, x, y, "yak", "leather", { chars: "aH", rows: [16, 21], cols: [4, 7] });
  // The goggles: up on the head (drawn), or down over the eyes.
  const DOWN = { moves: [{ chars: "SZl", rows: [3, 3], cols: [9, 18], dy: 2, to: "y" }] };
  const GLINT = { recolor: { l: LENS2 } };
  const pellets = (x, k) => ["dots", k ? WHITE : FLASH, x, 12, x + 2, 15, x + 4, 13, x + 1, 16, x + 5, 11, x + 3, 17];

  // Attack: he swings the double-barrel down off his shoulder, levels it and lets go with both barrels
  // one after the other; the kick throws him back, the pellets spread, and he breaks it open to let
  // the two shells jump out.
  ACTIONS[NAME] = [
    P(ST(21, 12, -90), { head: [1, 0], ms: 140 }),
    P(LEVEL(), { head: [1, 0], ...DOWN, ms: 160 }),
    P(LEVEL(-2), { head: [1, 0], ...DOWN, dx: -1, vfx: [...flash(31, 14, true), pellets(36, 0)], ms: 80 }),
    P(LEVEL(), { head: [1, 0], ...DOWN, vfx: [smoke(32, 14, 1), pellets(44, 1)], ms: 80 }),
    P(LEVEL(-2), { head: [1, 0], ...DOWN, dx: -1, vfx: [...flash(31, 14, true), pellets(38, 0), pellets(50, 1)], ms: 80 }),
    P(LEVEL(), { head: [1, 0], ...DOWN, vfx: [smoke(32, 14, 2), ["dots", FLASH, 55, 10, 57, 18, 60, 13, 58, 15], ["dots", WHITE, 56, 14]], ms: 110 }),
    P(LEVEL(), { head: [1, 0], vfx: [smoke(33, 13, 2), shell(23, 10), shell(25, 9)], ms: 120 }),
    P(LEVEL(), { head: [1, 0], vfx: [shell(21, 6, BRASS2), shell(27, 7, BRASS2)], ms: 120 }),
    { vfx: [shell(20, 12), shell(29, 13)], ms: 130 },
    { vfx: [["dots", BRASS, 19, 35, 20, 35, 29, 35, 30, 35]], ms: 360 },
  ];

  RUN[NAME] = { back: { rows: [23, 35], cols: [9, 12] }, front: { rows: [23, 35], cols: [13, 17] }, hem: [23, 29], top: 20, dust: [9, 17] };

  // Done: the bounty is paid: he tosses a bag of coin in his palm and coins spill out over his hand.
  const bag = (y) => pix(5, y, [".rr.", "rrrr", "rrrr", ".rr."], { r: "#7e4e26" });
  DONE[NAME] = [
    P(LH(6, 14), { vfx: bag(10), ms: 200 }),
    P(LH(6, 12), { vfx: [...bag(6), coins(7, 4)], ms: 160 }),
    P(LH(6, 14), { vfx: [...bag(10), coins(5, 7, 9, 6)], fx: [["star", 9, 5, WHITE]], ms: 160 }),
    P(LH(6, 12), { vfx: [...bag(6), coins(4, 3, 8, 2, 10, 4)], ms: 160 }),
    P(LH(6, 14), { blink: 1, vfx: [...bag(10), coins(3, 34, 10, 35)], ms: 260 }), { ms: 400 },
  ];

  // Sleep: goggles pulled down as a sleep mask, chin on the scarf, the gun still on his shoulder.
  SLEEP[NAME] = [
    { ...DOWN, head: [0, 1], band: 1, fx: [["zs", 21, -3, SAND]], ms: 1400 },
    { ...DOWN, head: [0, 1], band: 1, fx: [["zs", 21, -3, SAND], ["z", 24, -8, BRASS]], ms: 1400 },
    { ...DOWN, head: [0, 1], ms: 700 },
  ];

  // Approval: he snaps the goggles down and the lenses flash; the "!" is brass.
  APPROVAL[NAME] = [
    { ...DOWN, ms: 120 },
    { ...DOWN, ...GLINT, glow: 1, vfx: [bang(14, -8, BRASS)], ms: 300 },
    { ...DOWN, head: [1, 0], vfx: [bang(14, -8, FLASH)], fx: [["star", 17, 4, WHITE]], ms: 300 },
    { ...DOWN, head: [1, 0], vfx: [bang(14, -8, BRASS)], ms: 300 },
  ];

  // Search: goggles down, he turns the lens rings to zoom, scanning; the lens catches what he wants.
  SEARCH[NAME] = [
    { ...DOWN, head: [1, 0], ms: 260 },
    P(LH(16, 6), { ...DOWN, head: [1, 0], vfx: [["ring", 16, 5, 2, 2, LENS, true]], ms: 260 }),
    P(LH(16, 6), { ...DOWN, head: [2, 0], vfx: [["ring", 17, 5, 3, 3, LENS, true]], ms: 260 }),
    P(LH(16, 6), { ...DOWN, ...GLINT, head: [2, -1], glow: 1, vfx: [["ring", 17, 4, 3, 3, LENS2, false]], fx: [["bang", 10, -8, BRASS]], ms: 380 }),
    { ms: 260 },
  ];

  // Fail: he pulls the trigger and the gun jams: a puff from the breech, nothing else. He shakes it.
  FAIL[NAME] = [
    P(LEVEL(), { head: [1, 0], ms: 200 }),
    P(LEVEL(), { head: [1, 0], vfx: [["dots", SMOKE2, 18, 13, 19, 12]], fx: [["spark", 18, 13, FLASH]], ms: 120 }),
    P(LEVEL(), { head: [1, 1], vfx: [smoke(18, 11, 1)], ms: 200 }),
    P(LEVEL(1), { head: [1, 1], dx: 1, ms: 90 }), P(LEVEL(-1), { head: [1, 1], dx: -1, ms: 90 }), P(LEVEL(1), { head: [1, 1], ms: 90 }),
    P(LEVEL(), { head: [0, 2], band: 1, fx: [["dizzy", 12, -6, SMOKE]], ms: 800 }),
  ];

  // Hello: two fingers off the goggles in a lazy salute.
  HELLO[NAME] = [
    P(LH(10, 3), { head: [1, 0], ms: 180 }),
    P(LH(8, 1), { head: [1, 0], ms: 200 }),
    P(LH(6, 2), { head: [1, 0], blink: 1, ms: 160 }),
    { ms: 400 },
  ];

  const list = (n) => [...pix(1, 8, ["pppppp", "pk.kkp", "p.....", "pkk.kp", "pppppp", "pk.kkp", "pppppp"], { p: PAPER, k: PAPERD }),
    ...[[2, 9, 6, 9], [2, 11, 6, 11], [2, 13, 6, 13]].slice(0, n).map(([x0, y, x1]) => ["trail", x0, y, x1, y, RED])];
  const flask = ["dots", "#b8c0d0", 17, 8, 18, 8, 17, 9, 18, 9, 17, 10, 18, 10];
  const map = (stab) => [...pix(22, 19, ["mmmmmmmm", "mllmmmlm", "mmmlmmmm", "mlmmmllm", "mmmmmmmm"], { m: MAPC, l: "#8a7050" }), ...(stab ? [["dots", "#b8c0d0", 27, 16, 27, 17, 27, 18], ["dots", RED, 27, 20]] : [])];

  UNIQUE[NAME] = {
    // Thinking: he turns a spare shell over and over in his fingers.
    think: { loop: true, frames: [0, 1, 2, 3].map((k) => P(LH(13, 10), { head: [0, k === 3 ? 0 : 1], blink: k === 3 ? 1 : 0, vfx: [k % 2 ? ["dots", BRASS, 13, 8, 14, 8] : shell(13, 7)], ms: 240 })) },
    // Reading: his list of bounties, names crossed out one by one.
    read: { loop: true, frames: [1, 2, 3, 3].map((n, k) => P(LH(5, 15), { head: [-1, 1], blink: k === 3 ? 1 : 0, vfx: list(n), ms: k === 3 ? 160 : 500 })) },
    // Asking: he pushes the goggles up his forehead with one finger and frowns.
    question: { loop: true, frames: [
      P(LH(13, 3), { head: [1, 0], fx: [["ask", 16, -8, BRASS]], ms: 260 }),
      P(LH(13, 2), { head: [1, 1], fx: [["ask", 16, -8, FLASH]], ms: 400 }),
      { head: [1, 1], blink: 1, fx: [["ask", 16, -8, BRASS]], ms: 140 },
    ] },
    // Listening: he presses the stock to the ground and his ear to the stock.
    listen: { loop: true, frames: [
      P(ST(21, 22, -90), { head: [1, 2], band: 1, vfx: [["arc", 30, 30, 3, 150, 210, SAND, 1]], ms: 260 }),
      P(ST(21, 22, -90), { head: [1, 2], band: 1, vfx: [["arc", 30, 30, 5, 150, 210, SAND, 1]], ms: 260 }),
      P(ST(21, 22, -90), { head: [1, 2], band: 1, blink: 1, ms: 400 }),
    ] },
    // Speaking: through the scarf, flat and short; the scarf flutters with each word.
    speak: { loop: true, frames: [
      { fx: [["talk", 16, -7, SAND]], moves: [{ chars: "R", rows: [8, 11], cols: [5, 18], dx: 1 }], ms: 160 },
      { fx: [["talk", 16, -7, BRASS]], ms: 140 },
      { fx: [["talk", 16, -7, SAND]], moves: [{ chars: "R", rows: [8, 11], cols: [5, 18], dx: 1 }], ms: 160 },
      { blink: 1, ms: 120 }, { ms: 300 },
    ] },
    // Dancing: he flips a shell up and catches it, in time with a heel-tap, over and over.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => P(LH(8, 14), {
      legs: [{ rows: [23, 35], cols: [9, 12], dy: k % 2 ? -2 : 0 }], vfx: [shell(8, [11, 4, 0, 4][k], k === 2 ? BRASS2 : BRASS)], fx: k === 0 ? [["spark", 10, 34, FLASH]] : [], ms: 180,
    })) },
    // Swallowing: a pull from a hip flask, and a hard blink after it.
    swallow: { loop: false, frames: [
      P(LH(17, 11), { head: [0, -1], vfx: [flask], ms: 260 }),
      P(LH(18, 8), { head: [0, -2], vfx: [["dots", "#b8c0d0", 19, 6, 20, 6, 19, 7, 20, 7]], ms: 300 }),
      { band: 1, blink: 1, ms: 200 }, { blink: 1, ms: 200 }, { ms: 400 },
    ] },
    // Preening: he polishes the goggle lenses with the end of his red scarf until they shine.
    preen: { loop: false, frames: [0, 1, 2, 3].map((k) => P(LH(12 + (k % 2) * 4, 4), { head: [0, 1], recolor: k === 3 ? { l: LENS2 } : {}, vfx: [["dots", RED, 12 + (k % 2) * 4, 5, 13 + (k % 2) * 4, 5]], fx: k === 3 ? [["star", 16, 1, WHITE]] : [], ms: 200 })).concat([{ ms: 400 }]) },
    // Startled: his finger slips and both barrels go off straight up out of the tile; he flinches.
    startle: { loop: false, frames: [
      { dy: -2, vfx: [["dots", FLASH, 22, -1, 23, -2, 22, -3], ["dots", WHITE, 22, -2]], fx: [["bang", 12, -8, FLASH]], ms: 110 },
      { dy: -1, vfx: [smoke(22, -4, 2)], fx: [["bang", 12, -8, FLASH]], ms: 160 },
      { head: [-1, 1], vfx: [smoke(22, -7, 1)], ms: 300 }, { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Basking: goggles down against the glare, the sun burning in the lenses.
    sun: { loop: true, frames: [0, 1].map((k) => ({ ...DOWN, head: [0, -1], recolor: { l: k ? LENS2 : "#ffd25a" }, vfx: [["dots", "#ffe08a", 25, -6, 26, -7, 27, -6, 26, -5, 26, -6]], fx: k ? [["star", 14, 3, WHITE]] : [], ms: 700 })) },
    // Threatening: the gun comes down level at you, goggles down, his eye red behind the lens.
    threat: { loop: true, frames: [
      P(LEVEL(), { ...DOWN, recolor: { l: RED }, glow: 1, ms: 360 }),
      P(LEVEL(1), { ...DOWN, dx: 1, recolor: { l: RED }, fx: [["vein", 18, -7, RED]], ms: 90 }),
      P(LEVEL(), { ...DOWN, dx: -1, recolor: { l: RED }, fx: [["vein", 18, -7, RED]], ms: 90 }),
      P(LEVEL(), { ...DOWN, recolor: { l: "#8a2a2a" }, ms: 320 }),
    ] },
    // Gaping: a yawn, and one shell slips out of the bandolier and drops.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 300 },
      { head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [18, 21], dy: 1 }], ms: 300 },
      { head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [18, 21], dy: 1 }], vfx: [shell(12, 20)], ms: 200 },
      { vfx: [shell(12, 28)], ms: 160 }, { vfx: [["dots", BRASS, 12, 35, 13, 35]], ms: 300 }, { blink: 1, ms: 120 },
    ] },
    fly: { loop: true, frames: GK.rise([shell(9, 33), shell(16, 34)]) },
    // Editing: he thumbs new shells into the bandolier, one loop at a time.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => P(LH(9 + k, 14 + k), { head: [-1, 1], vfx: [shell(9 + k, 12 + k, k === 3 ? BRASS2 : BRASS)], ms: 220 })) },
    // Planning: he spreads a map on the ground and drives his knife into the spot.
    plan: { loop: true, frames: [
      P(LH(24, 18), { head: [1, 2], vfx: map(false), ms: 300 }),
      P(LH(27, 14), { head: [1, 2], vfx: map(false), ms: 200 }),
      P(LH(27, 15), { head: [1, 2], vfx: map(true), fx: [["spark", 27, 19, WHITE]], ms: 420 }),
      P(LH(27, 15), { head: [1, 2], blink: 1, vfx: map(true), ms: 160 }),
    ] },
    // A helper: he flips a gold coin off his thumb to someone out of sight, who goes to do the job.
    subagent: { loop: true, frames: [
      P(LH(9, 12), { head: [1, 0], vfx: [coins(10, 11)], ms: 200 }),
      P(LH(9, 10), { head: [1, 0], vfx: [coins(14, 4)], fx: [["star", 14, 3, WHITE]], ms: 140 }),
      { head: [1, -1], vfx: [coins(20, 0)], ms: 140 },
      { head: [1, -1], vfx: [coins(26, 2)], ms: 140 },
      { head: [1, 0], vfx: [coins(32, 8)], ms: 140 },
      { head: [1, 0], fx: [["talk", 28, -4, SAND]], ms: 300 }, { blink: 1, ms: 300 },
    ] },
    // The web: goggles down, the lenses telescope out ring by ring to see across the whole country.
    web: { loop: true, frames: [
      { ...DOWN, head: [1, 0], ms: 200 },
      { ...DOWN, head: [1, 0], vfx: [["ring", 20, 5, 1, 1, LENS, false]], ms: 140 },
      { ...DOWN, head: [1, 0], vfx: [["ring", 20, 5, 1, 1, LENS, false], ["ring", 23, 5, 2, 2, LENS, false]], ms: 140 },
      { ...DOWN, head: [1, 0], vfx: [["ring", 20, 5, 1, 1, LENS, false], ["ring", 23, 5, 2, 2, LENS, false], ["ring", 27, 5, 3, 3, LENS2, false]], ms: 300 },
      { ...DOWN, ...GLINT, head: [1, 0], glow: 1, vfx: [["ring", 27, 5, 3, 3, LENS2, false]], fx: [["star", 31, 0, WHITE]], ms: 320 },
      { blink: 1, ms: 240 },
    ] },
  };

  BIRDS[NAME] = GK.bird("melambrotus");
  HEADS[NAME] = { rows: [
    "..vvvv...", ".SZllZZ..", ".yyyyyy..", ".yykekybb", ".yyyyybbB", "...RHR...",
  ], pal: { v: "#4a5464", S: "#2a2226", Z: "#e0b048", l: "#5a8aa0", y: "#f0b440", k: INK, e: "#d83a2a", b: "#e8e8e8", B: "#7e4e26", R: "#b82e2a", H: "#b82e2a" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
