// Era IV. The Velvet Mobster's own clips: a boss who never hurries. Everything he does goes through
// the cigar, the fedora and the drum gun; he plans heists, counts money and sends the car.
{
  const NAME = "Velvet Mobster";
  const { BRASS, FLASH, WHITE, SMOKE, SMOKE2, EMBER, RED, INK, P, flash, shot, shell, smoke, bills, hand, bang } = GK;
  const PAPER = "#e2e2e8", PAPERD = "#9a9aa6", BLUE = "#2e4a7a", BLUEL = "#9ab4e0", CAR = "#1e1e28", CARL = "#4a4a5e";

  // The fedora on its own, and the cigar with its ember.
  const HAT = (dy, dx = 0) => ({ moves: [{ chars: "hB", rows: [0, 5], cols: [5, 23], dx, dy }] });
  const CIGAR = (dy, dx = 0) => ({ moves: [{ chars: "GE", rows: [9, 9], cols: [18, 23], dx, dy }] });
  const NOCIGAR = { drop: { chars: "GE", rows: [9, 9], cols: [18, 23] } };
  const LIT = { E: FLASH }, HOT = { E: "#fff1a8" };
  // His free left hand, gloved white, out of the sleeve.
  const LH = (x, y) => hand(5, 13, x, y, "suit", "whiteH", { chars: "a", rows: [12, 18], cols: [3, 6] });
  const ring = (x, y, r = 1, c = SMOKE) => ["ring", x, y, r + 1, r, c, false];

  // Attack: a drum-gun burst from the hip. The gun bucks, the muzzle flashes, a line of shots runs out
  // and the brass pours out of the side; he stops, and blows the smoke off the cigar.
  ACTIONS[NAME] = [
    { gear: [0, -1], recolor: LIT, ms: 160 },
    { gear: [-1, 0], recolor: HOT, vfx: [...flash(29, 20), shot(32, 20, 44), shell(19, 17)], ms: 60 },
    { gear: [0, 0], vfx: [shot(34, 20, 54), shell(20, 14), shell(18, 18)], ms: 60 },
    { gear: [-1, 0], recolor: HOT, vfx: [...flash(29, 20), shot(32, 20, 48), shell(21, 12), shell(19, 16)], ms: 60 },
    { gear: [0, 0], vfx: [shot(38, 20, 60), shell(22, 11), shell(20, 13)], ms: 60 },
    { gear: [-1, 0], recolor: HOT, vfx: [...flash(29, 20), shot(32, 20, 52), shell(23, 13), ["dots", WHITE, 58, 19, 60, 21]], ms: 60 },
    { vfx: [smoke(31, 20, 2), ["dots", FLASH, 57, 18, 61, 22, 59, 20], shell(23, 18), shell(21, 22)], ms: 120 },
    { vfx: [smoke(32, 19, 2), ["dots", BRASS, 17, 35, 19, 35, 21, 35, 23, 35, 20, 34]], ms: 200 },
    { head: [0, -1], recolor: LIT, vfx: [ring(25, 5), ["dots", BRASS, 17, 35, 19, 35, 21, 35, 23, 35, 20, 34]], ms: 260 },
    { head: [0, -1], vfx: [ring(26, 1, 2, SMOKE2)], ms: 300 },
  ];

  // Running: he holds the hat on with one hand as he goes.
  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 12] }, front: { rows: [27, 35], cols: [14, 20] }, top: 20, dust: [7, 17], extra: LH(11, 3) };

  // Done: he tips the fedora, the ember glows and one perfect smoke ring goes up.
  DONE[NAME] = [
    P(LH(12, 4), { ms: 160 }),
    P(LH(12, 2), HAT(-2), { recolor: LIT, ms: 220 }),
    P(LH(12, 2), HAT(-2), { recolor: HOT, glow: 1, vfx: [ring(25, 6)], ms: 200 }),
    P(LH(12, 4), { vfx: [ring(26, 2, 2)], ms: 220 }),
    { vfx: [ring(27, -3, 3, SMOKE2)], ms: 260 }, { blink: 1, ms: 120 }, { ms: 400 },
  ];

  // Sleep: the fedora slides down over his eyes, the ember dims, and his "z" is cigar smoke.
  SLEEP[NAME] = [
    { ...HAT(2), band: 1, blink: 1, recolor: { E: "#8a3a1a" }, fx: [["zs", 24, -2, SMOKE]], ms: 1400 },
    { ...HAT(2), band: 1, blink: 1, recolor: { E: EMBER }, fx: [["zs", 24, -2, SMOKE], ["z", 27, -7, SMOKE2]], ms: 1400 },
    { ...HAT(2), blink: 1, recolor: { E: "#8a3a1a" }, ms: 700 },
  ];

  // Approval: he takes the cigar out and points it at you; the "!" is its ember, flaring.
  APPROVAL[NAME] = [
    P(LH(20, 10), NOCIGAR, { vfx: [["dots", "#7e4e26", 21, 9, 22, 9], ["dots", FLASH, 23, 9]], ms: 160 }),
    P(LH(23, 8), NOCIGAR, { vfx: [["dots", "#7e4e26", 24, 7, 25, 7], ["dots", FLASH, 26, 7], bang(26, -6, EMBER)], lamp: { x: 26, y: 0, r: 7, c: "#ffa040" }, ms: 300 }),
    P(LH(23, 8), NOCIGAR, { vfx: [["dots", "#7e4e26", 24, 7, 25, 7], ["dots", "#fff1a8", 26, 7], bang(26, -6, FLASH)], lamp: { x: 26, y: 0, r: 7, c: "#ffa040" }, ms: 300 }),
    P(LH(23, 8), NOCIGAR, { blink: 1, vfx: [["dots", "#7e4e26", 24, 7, 25, 7], ["dots", FLASH, 26, 7], bang(26, -6, EMBER)], ms: 160 }),
  ];

  // Search: he strikes a match and holds it up, peering into the dark by its light.
  const match = (k) => [["dots", "#a46e3c", 26, 8 + k, 26, 9 + k], ["dots", k ? FLASH : WHITE, 26, 7 + k]];
  SEARCH[NAME] = [
    P(LH(25, 11), { head: [1, 0], vfx: [["dots", WHITE, 27, 9]], fx: [["spark", 27, 9, FLASH]], ms: 120 }),
    P(LH(26, 10), { head: [1, 0], vfx: match(0), lamp: { x: 26, y: 7, r: 10, c: "#ffb050" }, ms: 280 }),
    P(LH(26, 10), { head: [2, 0], vfx: match(1), lamp: { x: 26, y: 8, r: 11, c: "#ffb050" }, ms: 280 }),
    P(LH(26, 10), { head: [2, 1], vfx: match(0), lamp: { x: 26, y: 7, r: 10, c: "#ffb050" }, ms: 280 }),
    P(LH(26, 10), { head: [2, 1], vfx: match(1), lamp: { x: 26, y: 8, r: 12, c: "#ffb050" }, fx: [["bang", 18, -6, FLASH]], ms: 360 }),
    { vfx: [["dots", SMOKE2, 26, 6, 27, 4]], ms: 260 },
  ];

  // Fail: his jaw drops and the cigar falls out of his beak, bounces off his shoes and goes out.
  FAIL[NAME] = [
    { ...CIGAR(1), ms: 120 },
    { ...CIGAR(8), head: [0, 1], ms: 110 },
    { ...CIGAR(18), head: [0, 1], ms: 110 },
    { ...CIGAR(25, -2), head: [0, 2], ms: 120 },
    { ...CIGAR(25, -3), head: [0, 2], band: 1, recolor: { E: "#5a2a14" }, vfx: [["dots", SMOKE2, 19, 32, 20, 30]], ms: 800 },
    { ...CIGAR(25, -3), head: [0, 2], band: 1, blink: 1, recolor: { E: "#3a2a24" }, ms: 700 },
  ];

  // Hello: two fingers to the brim of the fedora.
  HELLO[NAME] = [
    P(LH(13, 4), { head: [1, 0], ms: 180 }),
    P(LH(13, 3), HAT(-1), { head: [1, 0], ms: 200 }),
    P(LH(16, 4), HAT(0, 1), { head: [1, 0], blink: 1, ms: 160 }),
    P(LH(13, 4), { head: [1, 0], recolor: LIT, ms: 200 }),
    { ms: 400 },
  ];

  const paper = (k) => pix(17, 9, ["pppppppp", "pllpplll", "pppppppp", k ? "pllllpll" : "plllplll", "pppppppp", "pllpllll", "pppppppp"], { p: PAPER, l: PAPERD });
  const blueprint = (n) => [...pix(22, 18, ["bbbbbbbbb", "bwbbbwbbb", "bwwwwwbbb", "bbbbbwbbb", "bbbbbwwwb", "bbbbbbbbb"], { b: BLUE, w: BLUEL }),
    ...(n > 0 ? [["dots", RED, 24, 20]] : []), ...(n > 1 ? [["dots", RED, 27, 21]] : []), ...(n > 2 ? [["dots", RED, 29, 22, 28, 21, 28, 23, 30, 21, 30, 23]] : [])];
  const car = (x) => pix(x, 29, ["..kkkk..", ".kllllk.", "kkkkkkkk", "kwkkkkwk", ".k....k."], { k: CAR, l: CARL, w: "#8a8a96" });
  const cup = ["dots", WHITE, 21, 12, 22, 12, 23, 12, 21, 13, 22, 13, 23, 13, 24, 12];
  // A handset 3 px wide in two tones: a 1 px ink line was lost against the white face.
  const phone = pix(14, 4, [".kk", "kKk", "kk.", "kk.", "kk.", "kKk", ".kk"], { k: "#3a3a46", K: "#8a8a9a" });

  UNIQUE[NAME] = {
    // Thinking: he drums gloved fingers on the gun's drum while the cigar smoke curls up in a line.
    think: { loop: true, frames: [
      P(LH(11, 22), { recolor: LIT, vfx: [["dots", SMOKE, 23, 7]], ms: 150 }),
      P(LH(12, 22), { vfx: [["dots", SMOKE, 23, 5]], ms: 150 }),
      P(LH(11, 22), { recolor: LIT, vfx: [["dots", SMOKE, 24, 3, 23, 6]], ms: 150 }),
      P(LH(12, 22), { head: [0, -1], vfx: [["dots", SMOKE, 24, 1, 23, 4], ["dots", SMOKE2, 25, -1]], ms: 300 }),
      P(LH(12, 22), { head: [0, -1], blink: 1, ms: 140 }),
    ] },
    // Reading: the morning paper held open, his name in it again.
    read: { loop: true, frames: [
      P(LH(16, 13), { head: [0, 1], vfx: paper(0), ms: 700 }),
      P(LH(16, 13), { head: [0, 1], vfx: paper(1), ms: 700 }),
      P(LH(16, 13), { head: [0, 1], blink: 1, vfx: paper(1), ms: 140 }),
    ] },
    // Asking: one long puff and the smoke hangs in the shape of a "?".
    question: { loop: true, frames: [
      { head: [1, 0], recolor: HOT, vfx: [["dots", SMOKE, 24, 6]], ms: 200 },
      { head: [1, 0], vfx: [["dots", SMOKE, 24, 2, 25, 2, 26, 2, 26, 3]], ms: 180 },
      { head: [1, 1], vfx: [["dots", SMOKE, 24, 0, 25, 0, 26, 0, 26, 1, 25, 2], ["dots", SMOKE2, 25, 4]], ms: 520 },
      { head: [1, 1], blink: 1, vfx: [["dots", SMOKE2, 24, -1, 25, -1, 26, -1, 26, 0, 25, 1, 25, 3]], ms: 160 },
    ] },
    // Listening: a telephone receiver at his ear, the line crackling.
    listen: { loop: true, frames: [
      P(LH(14, 9), { head: [-1, 0], vfx: [...phone, ["arc", 12, 7, 2, 150, 210, SMOKE, 1]], ms: 260 }),
      P(LH(14, 9), { head: [-1, 0], vfx: [...phone, ["arc", 12, 7, 3, 150, 210, SMOKE2, 1]], ms: 260 }),
      P(LH(14, 9), { head: [-1, 1], vfx: [...phone], ms: 400 }),
      P(LH(14, 9), { head: [-1, 1], blink: 1, vfx: [...phone], ms: 120 }),
    ] },
    // Speaking: the cigar bobs with every word and each word comes out in a puff.
    speak: { loop: true, frames: [
      { ...CIGAR(-1), fx: [["talk", 22, -6, SMOKE]], vfx: [smoke(25, 7)], ms: 150 },
      { fx: [["talk", 22, -6, SMOKE2]], ms: 130 },
      { ...CIGAR(-1), recolor: LIT, fx: [["talk", 22, -6, SMOKE]], vfx: [smoke(26, 6)], ms: 150 },
      { blink: 1, ms: 110 }, { ms: 300 },
    ] },
    // Dancing: a slow swing step, the hat tipped one way and then the other, the feet sliding.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => ({
      ...HAT(0, k % 2 ? 1 : -1), dx: [0, 1, 0, -1][k], legs: [{ rows: [27, 35], cols: k % 2 ? [6, 12] : [14, 20], dx: k % 2 ? -1 : 1 }],
      recolor: k % 2 ? LIT : {}, fx: k === 1 ? [["note", 26, -4, RED]] : [], ms: 220,
    })) },
    // Swallowing: an espresso, pinkie out, in one go.
    swallow: { loop: false, frames: [
      P(LH(20, 13), NOCIGAR, { head: [0, 0], vfx: [cup], ms: 260 }),
      P(LH(21, 10), NOCIGAR, { head: [0, -1], vfx: [["dots", WHITE, 22, 9, 23, 9, 24, 9]], ms: 220 }),
      P(LH(20, 13), NOCIGAR, { head: [0, 0], vfx: [cup], ms: 200 }),
      { band: 1, ms: 200 }, { blink: 1, ms: 160 }, { recolor: LIT, ms: 400 },
    ] },
    // Preening: he straightens his tie and flicks a speck off the lapel.
    preen: { loop: false, frames: [
      P(LH(13, 12), { head: [0, 1], ms: 220 }),
      P(LH(13, 15), { head: [0, 1], moves: [{ chars: "r", rows: [12, 16], cols: [12, 14], dx: 1 }], ms: 180 }),
      P(LH(13, 15), { head: [0, 1], ms: 180 }),
      P(LH(18, 14), { head: [0, 1], vfx: [["dots", PAPERD, 21, 13]], ms: 160 }),
      { head: [0, 1], vfx: [["dots", PAPERD, 24, 15]], fx: [["star", 13, 13, WHITE]], ms: 260 },
      { ms: 400 },
    ] },
    // Startled: the cigar shoots straight up out of his beak and he catches it in his teeth.
    startle: { loop: false, frames: [
      { ...CIGAR(-6), dy: -2, fx: [["bang", 14, -8, FLASH]], ms: 110 },
      { ...CIGAR(-12), dy: -1, fx: [["bang", 14, -8, FLASH]], ms: 140 },
      { ...CIGAR(-7), fx: [["bang", 14, -8, FLASH]], ms: 110 },
      { recolor: HOT, ms: 300 }, { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Basking: a fresh cigar lit off a silver lighter, the flame cupped in his hand; he savours it.
    sun: { loop: true, frames: [
      P(LH(22, 11), { head: [0, -1], blink: 1, vfx: [["dots", "#b8c0d0", 22, 10, 23, 10], ["dots", FLASH, 23, 9], ["dots", WHITE, 23, 8]], lamp: { x: 23, y: 8, r: 8, c: "#ffb050" }, ms: 500 }),
      P(LH(22, 11), { head: [0, -1], blink: 1, recolor: HOT, vfx: [["dots", "#b8c0d0", 22, 10, 23, 10], ["dots", FLASH, 23, 8]], lamp: { x: 23, y: 8, r: 8, c: "#ffb050" }, ms: 500 }),
      { head: [0, -1], blink: 1, recolor: LIT, vfx: [ring(25, 4), ["dots", SMOKE2, 24, 7]], ms: 700 },
      { head: [0, -1], blink: 1, vfx: [ring(26, 0, 2, SMOKE2)], ms: 700 },
    ] },
    // Threatening: he swings the gun up level and racks it, the tie flaring red and the ember burning.
    threat: { loop: true, frames: [
      { gear: [0, -1], recolor: { E: "#fff1a8", r: RED }, glow: 1, ms: 300 },
      { gear: [-2, -1], recolor: { E: "#fff1a8", r: RED }, glow: 1, fx: [["spark", 20, 18, FLASH]], ms: 90 },
      { gear: [0, -1], dx: 1, recolor: { E: "#fff1a8", r: RED }, glow: 1, fx: [["vein", 21, -7, RED]], ms: 90 },
      { gear: [0, -1], recolor: { E: FLASH, r: RED }, ms: 360 },
    ] },
    // Gaping: a long yawn round the cigar; the cigar stays stuck to his lower beak.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 300 },
      { head: [0, -1], blink: 1, ...CIGAR(1), moves: [{ chars: "b", rows: [8, 9], cols: [22, 26], dy: 1 }], ms: 400 },
      { head: [0, -1], blink: 1, ...CIGAR(1), moves: [{ chars: "b", rows: [8, 9], cols: [22, 26], dy: 1 }], vfx: [smoke(25, 6)], ms: 300 },
      { blink: 1, ms: 160 }, { ms: 500 },
    ] },
    // Taking off: on a cloud of cigar smoke, the hat held on.
    fly: { loop: true, frames: GK.rise([ring(24, 4)]).map((f) => P(LH(11, 3), f)) },
    // Editing: he counts a stack of bills, licking a finger, flicking them one by one.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => P(LH(21 + (k % 2), 20), { head: [1, 1], vfx: [...bills(22, 21, 22, 22), ...bills(24 + k * 2, 18 - k)], ms: 180 })) },
    // Planning: the blueprint of a bank spread out; he marks the way in with red, and the last mark is
    // the vault.
    plan: { loop: true, frames: [0, 1, 2, 3, 3].map((n, k) => P(LH(22 + n * 2, 19), { head: [1, 2], blink: k === 4 ? 1 : 0, recolor: n === 3 ? LIT : {}, vfx: blueprint(n), ms: k === 3 ? 420 : 300 })) },
    // A helper: a snap of the fingers, and the black car pulls out from behind him and drives off.
    subagent: { loop: true, frames: [
      P(LH(13, 9), { head: [1, 0], fx: [["spark", 14, 7, WHITE]], ms: 220 }),
      { head: [1, 0], vfx: car(-4), ms: 140 },
      { head: [1, 0], vfx: [...car(6), ["dots", SMOKE2, 3, 32]], ms: 120 },
      { head: [1, 0], vfx: [...car(16), smoke(13, 32)], ms: 120 },
      { head: [1, 0], vfx: [...car(26), smoke(23, 32)], ms: 120 },
      { vfx: [smoke(31, 32, 2)], ms: 200 }, { blink: 1, ms: 300 },
    ] },
    // The web: he makes a call. The line rings out far away, and an answer comes back.
    web: { loop: true, frames: [
      P(LH(14, 9), { head: [-1, 0], vfx: [...phone], ms: 260 }),
      P(LH(14, 9), { head: [-1, 0], vfx: [...phone, ["arc", 26, 0, 3, -50, 50, SMOKE, 1]], ms: 180 }),
      P(LH(14, 9), { head: [-1, 0], vfx: [...phone, ["arc", 28, 0, 5, -50, 50, SMOKE2, 1]], ms: 180 }),
      P(LH(14, 9), { head: [-1, 0], vfx: [...phone], ms: 260 }),
      P(LH(14, 9), { head: [-1, 1], recolor: LIT, vfx: [...phone, ["arc", 30, 0, 3, 130, 230, FLASH, 1]], fx: [["star", 31, -4, FLASH]], ms: 320 }),
      { blink: 1, ms: 240 },
    ] },
  };

  BIRDS[NAME] = GK.bird("trigonoceps");
  HEADS[NAME] = { rows: [
    "...hhh...", ".hhhhhhh.", "..wwwwww.", ".wwwwkycc", ".wwwwwwbb", "...wHw...",
  ], pal: { h: "#34344a", w: "#e6e6ec", k: INK, y: "#c8822a", c: "#7090c4", b: "#e07a84", H: "#e6e6ec" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
