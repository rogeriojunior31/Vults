// Era IV. The Riot Grenadier's own clips: loud, quick and never still. Everything he does goes through
// the mohawk, the grenades on his belt and the drum launcher; spray cans, gum and a rat for a friend.
{
  const NAME = "Riot Grenadier";
  const { BRASS, FLASH, WHITE, SMOKE, SMOKE2, EMBER, RED, INK, P, flash, shell, smoke, hand, bang } = GK;
  const NADE = "#425a2e", NADE2 = "#7a9a50", PINK = "#ff7ab8", PINK2 = "#ffb0d4", SPRAY = "#3ad0e8", SKIN = "#8a5a34";
  const CAN = "#b8c0d0", RAT = "#6a6470", RAT2 = "#9a92a0", HAIR = { R: "#ff6a4a" };

  // 3 x 3 with a lit face and a 2 px lever: a 2 x 2 grenade was lost in flight at 1x.
  const nade = (x, y) => [["dots", NADE, x, y + 1, x + 2, y, x + 1, y + 2, x + 2, y + 1, x + 2, y + 2, x, y + 2], ["dots", NADE2, x, y, x + 1, y, x + 1, y + 1], ["dots", BRASS, x + 1, y - 1, x + 2, y - 1]];
  const OFF = { drop: { chars: "g", rows: [21, 21], cols: [17, 17], to: "L" } };
  // His free left hand out of the leather sleeve; the drawn arm and fist go first.
  const LH = (x, y) => hand(6, 13, x, y, "black", "walnut", { chars: "aH", rows: [13, 19], cols: [5, 6] });
  // Index and little finger up over a fist at (x, y).
  const horns = (x, y) => ["dots", SKIN, x, y - 1, x, y - 2, x + 1, y - 1, x + 1, y - 2];
  const HAWK = (dy, dx = 0) => ({ moves: [{ chars: "R", rows: [0, 2], cols: [9, 19], dx, dy }] });
  const spikes = (c) => ["dots", c, 10, -1, 12, -1, 14, -1, 16, -1, 18, -1, 12, -2, 16, -2];

  // Attack: the launcher bucks and lobs a grenade in a high arc; it lands far off and goes up.
  const arc = [[34, 13], [39, 9], [44, 7], [49, 9], [53, 14], [56, 21], [58, 28]];
  ACTIONS[NAME] = [
    { gear: [0, -1], ms: 160 },
    { gear: [-1, 0], vfx: [...flash(30, 16, true), ...nade(...arc[0]), shell(18, 13)], lamp: { x: 31, y: 16, r: 8, c: "#ffb050" }, ms: 70 },
    { gear: [-1, 0], vfx: [smoke(31, 15, 2), ...nade(...arc[1]), shell(17, 11)], ms: 80 },
    ...arc.slice(2).map(([x, y], i) => ({ vfx: [smoke(32, 13 - i, 1), ...nade(x, y)], ms: 80 })),
    { vfx: [["burst", 58, 29, 5, EMBER]], lamp: { x: 58, y: 29, r: 12, c: "#ff8a3a" }, ms: 90 },
    { vfx: [["burst", 58, 29, 7, FLASH], smoke(58, 28, 3)], lamp: { x: 58, y: 29, r: 14, c: "#ffb050" }, ms: 100 },
    { head: [0, -1], recolor: HAIR, vfx: [smoke(57, 25, 3), smoke(61, 29, 2)], ms: 260 },
    { blink: 1, vfx: [smoke(58, 21, 2), ["dots", SMOKE2, 55, 18, 60, 17]], ms: 300 },
  ];

  // Running: one fist up in the air the whole way.
  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 11] }, front: { rows: [27, 35], cols: [13, 18] }, top: 20, dust: [7, 17], extra: LH(6, 4) };

  // Done: the horns up and a headbang, the mohawk flaring.
  const H = (y, p = {}) => P(LH(5, y), { vfx: [horns(5, y)] }, p);
  DONE[NAME] = [
    P(LH(6, 7), { ms: 140 }),
    H(3, { head: [0, 1], ms: 140 }),
    H(3, { recolor: HAIR, fx: [["note", 22, -6, RED]], ms: 140 }),
    H(3, { head: [0, 1], ms: 140 }),
    H(3, { recolor: HAIR, fx: [["note", 25, -8, RED]], ms: 300 }),
    { blink: 1, ms: 120 }, { ms: 400 },
  ];

  // Sleep: the mohawk wilts to one side and he snores through the gum.
  SLEEP[NAME] = [
    { ...HAWK(1, -1), band: 1, blink: 1, fx: [["zs", 23, -4]], ms: 1400 },
    { ...HAWK(2, -1), band: 1, blink: 1, fx: [["zs", 23, -4], ["z", 26, -9]], vfx: [["dots", PINK, 24, 7]], ms: 1400 },
    { ...HAWK(1, -1), blink: 1, ms: 700 },
  ];

  // Approval: every spike of the mohawk stands straight up and turns hot.
  APPROVAL[NAME] = [
    { recolor: HAIR, vfx: [spikes(RED)], ms: 160 },
    { recolor: { R: "#ffb04a" }, vfx: [spikes(EMBER), bang(24, -7, FLASH)], lamp: { x: 14, y: 0, r: 8, c: "#ff8a3a" }, ms: 300 },
    { recolor: HAIR, vfx: [spikes(RED), bang(24, -7, EMBER)], ms: 300 },
    { recolor: HAIR, blink: 1, vfx: [spikes(RED), bang(24, -7, FLASH)], ms: 160 },
  ];

  // Search: the launcher's laser sight sweeps the ground for something to hit.
  const laser = (x, y) => [["trail", 30, 16, x, y, "#ff3a3a"], ["dots", "#ffb0b0", x, y]];
  SEARCH[NAME] = [
    { gear: [0, -1], head: [1, 0], ms: 160 },
    { gear: [0, -1], head: [1, 0], vfx: laser(44, 20), ms: 220 },
    { gear: [0, -1], head: [1, 1], vfx: laser(52, 26), ms: 220 },
    { gear: [0, -1], head: [1, 1], vfx: laser(60, 30), ms: 220 },
    { gear: [0, -1], head: [1, 0], vfx: laser(48, 33), ms: 220 },
    { gear: [0, -1], head: [1, 0], blink: 1, vfx: [...laser(56, 33), ["dots", "#ff3a3a", 55, 33, 57, 33, 56, 32, 56, 34]], fx: [["bang", 18, -6, RED]], ms: 360 },
  ];

  // Fail: a dud. He lobs a grenade, it lands, fizzes, and does nothing at all.
  FAIL[NAME] = [
    P(LH(19, 11), OFF, { vfx: nade(20, 9), ms: 160 }),
    P(LH(23, 9), OFF, { vfx: nade(27, 22), ms: 100 }),
    P(OFF, { head: [1, 0], vfx: nade(25, 33), ms: 120 }),
    P(OFF, { head: [1, 1], vfx: [...nade(25, 33), ["dots", SMOKE, 26, 31, 27, 30]], ms: 300 }),
    P(OFF, { head: [1, 1], vfx: [...nade(25, 33), ["dots", SMOKE2, 27, 29, 26, 27]], ms: 400 }),
    P(OFF, { head: [1, 2], band: 1, vfx: nade(25, 33), fx: [["ask", 24, -6]], ms: 700 }),
    P(OFF, { head: [1, 2], band: 1, blink: 1, vfx: nade(25, 33), ms: 500 }),
  ];

  // Hello: a big open-handed wave over the mohawk.
  HELLO[NAME] = [
    P(LH(5, 5), { head: [1, 0], ms: 160 }),
    P(LH(2, 4), { head: [1, 0], ms: 160 }),
    P(LH(5, 5), { head: [1, 0], recolor: HAIR, ms: 160 }),
    P(LH(2, 4), { head: [1, 0], fx: [["spark", 0, 0, FLASH]], ms: 160 }),
    { blink: 1, ms: 140 }, { ms: 400 },
  ];

  const bubble = (r) => r ? [["ring", 25 + r, 7, r, r, PINK, false], ...(r > 1 ? [["ring", 25 + r, 7, r - 1, r - 1, PINK2, false]] : [])] : [];
  const zine = (k) => pix(16, 9, ["rrrrrr", k ? "rwwwwr" : "rwrrwr", "rrrrrr", k ? "wkwkww" : "wwkwkw", "wwwwww", "wkkwkw"], { r: RED, w: "#e2e2e8", k: INK });
  const QM = [[25, -6], [26, -7], [27, -7], [28, -6], [28, -5], [27, -4], [26, -3], [26, -2], [26, 0]];
  const spray = (n) => ["dots", SPRAY, ...QM.slice(0, n).flat()];
  const can = (x, y) => ["dots", CAN, x, y, x + 1, y, x, y + 1, x + 1, y + 1, x, y + 2, x + 1, y + 2];
  const cone = pix(24, 4, ["...ww", "..wrw", "wwrrw", "..wrw", "...ww"], { w: WHITE, r: RED });
  const cups = ["dots", INK, 11, 3, 12, 3, 11, 4, 12, 4, 11, 5, 12, 5];
  const flame = (k) => [["dots", k ? FLASH : EMBER, 7, 1], ["dots", WHITE, 7, k ? 0 : 1]];
  const TAG = [[22, 27], [23, 26], [24, 27], [25, 26], [26, 27], [27, 26], [28, 27], [29, 26], [25, 24], [26, 23], [27, 24], [26, 25]];
  const dots = (n) => [["dots", "#c8c8d0", ...[[30, 13], [32, 12], [33, 15], [33, 19], [33, 23], [32, 26], [31, 29]].slice(0, n).flat()]];
  const X = ["dots", RED, 28, 31, 32, 31, 29, 32, 31, 32, 30, 33, 29, 34, 31, 34, 28, 35, 32, 35];
  const rat = (x) => [...pix(x, 32, [".rrrr.", "rrrrrrk", "r.r.r."], { r: RAT, k: INK }), ["dots", RAT2, x + 1, 32], ["dots", PINK, x - 1, 33, x - 2, 33], ...nade(x + 2, 30)];

  UNIQUE[NAME] = {
    // Thinking: a pink bubble of gum grows off the end of his beak and pops.
    think: { loop: true, frames: [
      { vfx: bubble(1), ms: 260 },
      { vfx: bubble(2), ms: 280 },
      { head: [0, -1], vfx: bubble(3), ms: 360 },
      { vfx: [["dots", PINK, 26, 4, 30, 5, 31, 9, 27, 10, 24, 8]], fx: [["spark", 27, 6, PINK]], ms: 120 },
      { blink: 1, vfx: [["dots", PINK, 24, 7, 25, 8]], ms: 400 },
    ] },
    // Reading: a stapled zine with a red cover, pages flipped fast.
    read: { loop: true, frames: [
      P(LH(16, 14), { head: [0, 1], vfx: zine(0), ms: 500 }),
      P(LH(16, 14), { head: [0, 1], vfx: zine(1), ms: 500 }),
      P(LH(17, 14), { head: [0, 1], blink: 1, vfx: zine(1), ms: 140 }),
    ] },
    // Asking: he sprays a "?" in the air with a can of paint, stroke by stroke.
    question: { loop: true, frames: [
      P(LH(22, 2), { head: [1, 0], vfx: [can(22, 0), spray(3)], ms: 180 }),
      P(LH(23, 1), { head: [1, 0], vfx: [can(23, -1), spray(6)], ms: 180 }),
      P(LH(22, 3), { head: [1, 0], vfx: [can(22, 1), spray(9)], ms: 180 }),
      { head: [1, 1], vfx: [spray(9)], ms: 520 },
      { head: [1, 1], blink: 1, vfx: [spray(9)], ms: 160 },
    ] },
    // Listening: one hand on the headphones and the head nodding to the beat.
    listen: { loop: true, frames: [
      P(LH(10, 6), { vfx: [cups], fx: [["note", 3, -4, PINK]], ms: 220 }),
      P(LH(10, 7), { head: [0, 1], vfx: [cups], ms: 220 }),
      P(LH(10, 6), { vfx: [cups], fx: [["note", 1, -6, SPRAY]], ms: 220 }),
      P(LH(10, 7), { head: [0, 1], blink: 1, vfx: [cups], ms: 220 }),
    ] },
    // Speaking: a megaphone at the beak, every word a blast.
    speak: { loop: true, frames: [
      P(LH(23, 8), { vfx: cone, fx: [["talk", 28, -6, WHITE]], ms: 160 }),
      P(LH(23, 8), { vfx: [...cone, ["arc", 29, 6, 3, -45, 45, WHITE, 1]], ms: 140 }),
      P(LH(23, 8), { recolor: HAIR, vfx: [...cone, ["arc", 30, 6, 5, -45, 45, SMOKE, 1]], fx: [["talk", 28, -6, WHITE]], ms: 160 }),
      P(LH(23, 8), { blink: 1, vfx: cone, ms: 300 }),
    ] },
    // Dancing: the pogo. Straight up and down, the mohawk lagging behind every jump.
    dance: { loop: true, frames: [
      { dy: -2, ms: 110 },
      { dy: -4, ...HAWK(1), fx: [["note", 25, -8, RED]], ms: 130 },
      { dy: -2, ...HAWK(-1), ms: 110 },
      { vfx: [["dots", SMOKE2, 6, 35, 18, 35]], band: 1, ms: 160 },
    ] },
    // Swallowing: a can of soda in one go, then it gets crushed on his forehead and thrown away.
    swallow: { loop: false, frames: [
      P(LH(22, 9), { vfx: [["dots", RED, 23, 6, 24, 6, 23, 7, 24, 7, 23, 8, 24, 8]], ms: 260 }),
      P(LH(22, 6), { head: [0, -1], vfx: [["dots", RED, 23, 3, 24, 3, 23, 4, 24, 4, 23, 5, 24, 5]], ms: 400 }),
      P(LH(12, 1), { vfx: [["dots", RED, 13, -1, 14, -1, 13, 0, 14, 0, 13, 1, 14, 1]], ms: 160 }),
      P(LH(12, 2), { vfx: [["dots", RED, 13, 0, 14, 0, 13, 1, 14, 1]], fx: [["bang", 6, -6, FLASH]], ms: 200 }),
      P(LH(4, 8), { vfx: [["dots", RED, 0, 16, 1, 16]], ms: 140 }),
      { band: 1, fx: [["talk", 24, -6, PINK]], ms: 300 }, { blink: 1, ms: 160 }, { ms: 300 },
    ] },
    // Preening: he runs a hand up each spike of the mohawk, and each one stands sharper after it.
    preen: { loop: false, frames: [
      P(LH(9, 0), { head: [0, 1], ms: 200 }),
      P(LH(12, -1), { head: [0, 1], vfx: [["dots", RED, 10, -1]], ms: 180 }),
      P(LH(15, -1), { head: [0, 1], vfx: [["dots", RED, 10, -1, 12, -1, 12, -2]], ms: 180 }),
      P(LH(18, -1), { head: [0, 1], vfx: [spikes(RED)], ms: 180 }),
      { recolor: HAIR, vfx: [spikes(RED)], fx: [["star", 20, -4, WHITE]], ms: 300 },
      { ms: 400 },
    ] },
    // Startled: a grenade jumps off his belt and he juggles it, fumbling, until he has it.
    startle: { loop: false, frames: [
      P(OFF, { dy: -2, vfx: nade(18, 16), fx: [["bang", 12, -8, FLASH]], ms: 100 }),
      P(LH(12, 9), OFF, { dy: -1, vfx: nade(15, 5), ms: 110 }),
      P(LH(20, 6), OFF, { vfx: nade(22, 2), fx: [["drop", 9, -4]], ms: 110 }),
      P(LH(16, 9), OFF, { vfx: nade(17, 7), ms: 120 }),
      P(LH(19, 12), OFF, { vfx: nade(19, 10), ms: 300 }),
      P(LH(19, 12), OFF, { blink: 1, vfx: nade(19, 10), ms: 160 }),
      { ms: 300 },
    ] },
    // Basking: a lighter held up as at a gig, swaying slowly, eyes shut.
    sun: { loop: true, frames: [
      P(LH(6, 2), { head: [-1, 0], blink: 1, vfx: flame(0), lamp: { x: 7, y: 1, r: 8, c: "#ffb050" }, ms: 500 }),
      P(LH(7, 2), { blink: 1, vfx: [["dots", EMBER, 8, 1], ["dots", WHITE, 8, 0]], lamp: { x: 8, y: 1, r: 8, c: "#ffb050" }, ms: 500 }),
      P(LH(6, 2), { head: [1, 0], blink: 1, vfx: flame(1), lamp: { x: 7, y: 1, r: 9, c: "#ffb050" }, ms: 500 }),
      P(LH(7, 2), { blink: 1, vfx: [["dots", FLASH, 8, 1], ["dots", WHITE, 8, 0]], lamp: { x: 8, y: 1, r: 8, c: "#ffb050" }, ms: 500 }),
    ] },
    // Threatening: he pulls the pin with his beak and holds the live grenade up, fuse hissing.
    threat: { loop: true, frames: [
      P(LH(21, 8), OFF, { vfx: nade(22, 6), recolor: HAIR, ms: 260 }),
      P(LH(18, 5), OFF, { head: [-1, 0], vfx: [...nade(19, 3), ["ring", 25, 5, 1, 1, BRASS, false]], fx: [["vein", 14, -6, RED]], ms: 160 }),
      P(LH(18, 3), OFF, { vfx: [...nade(19, 1), ["dots", FLASH, 20, -1]], recolor: HAIR, lamp: { x: 20, y: 0, r: 6, c: "#ff8a3a" }, ms: 200 }),
      P(LH(18, 3), OFF, { vfx: [...nade(19, 1), ["dots", WHITE, 21, -2]], recolor: HAIR, ms: 200 }),
    ] },
    // Gaping: a yawn wide enough to show the gum.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 300 },
      { head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [18, 24], dy: 1 }], vfx: [["dots", INK, 19, 6, 20, 6, 21, 6], ["dots", PINK, 22, 6]], ms: 500 },
      { blink: 1, ms: 160 }, { ms: 500 },
    ] },
    // Taking off: fist in the air and up he goes on the smoke.
    fly: { loop: true, frames: GK.rise([["dots", EMBER, 9, 36, 15, 36]]).map((f) => P(LH(6, 4), f)) },
    // Editing: a tag sprayed on the wall beside him, stroke by stroke.
    edit: { loop: true, frames: [3, 6, 9, 12].map((n, k) => P(LH(19 + (k % 2) * 3, 22), {
      head: [1, 1], vfx: [can(20 + (k % 2) * 3, 20), ["dots", SPRAY, ...TAG.slice(0, n).flat()], ["dots", "#9ae8f4", (TAG[n - 1][0]) + 1, TAG[n - 1][1] - 1]], ms: 220,
    })) },
    // Planning: the shot drawn out first, a dotted arc to the mark.
    plan: { loop: true, frames: [1, 3, 5, 7, 7].map((n, k) => ({ gear: [0, -1], head: [1, 0], blink: k === 4 ? 1 : 0, vfx: [...dots(n), ...(n === 7 ? [X] : [])], ms: k === 3 ? 420 : 260 })) },
    // A helper: a whistle, and a rat runs out with a grenade on its back.
    subagent: { loop: true, frames: [
      { head: [1, 0], fx: [["note", 25, -6, WHITE]], ms: 220 },
      { head: [1, 1], vfx: rat(0), ms: 140 },
      { head: [1, 1], vfx: rat(8), ms: 140 },
      { head: [1, 1], vfx: rat(16), ms: 140 },
      { head: [1, 0], vfx: rat(24), ms: 140 },
      { head: [1, 0], vfx: rat(29), ms: 160 },
      { blink: 1, ms: 300 },
    ] },
    // The web: a flare fired straight up; off to the side, another flare answers.
    web: { loop: true, frames: [
      P(LH(8, 4), { head: [0, -1], vfx: [["dots", RED, 8, 2, 9, 2]], ms: 200 }),
      P(LH(8, 5), { head: [0, -1], vfx: [["trail", 9, 2, 10, -6, RED], ...flash(8, 1)], ms: 90 }),
      P(LH(8, 5), { head: [0, -1], vfx: [["burst", 11, -6, 3, RED]], lamp: { x: 11, y: -6, r: 10, c: "#ff5a3a" }, ms: 260 }),
      { head: [1, 0], vfx: [["dots", RED, 11, -3, 10, 0]], ms: 300 },
      { head: [1, 0], vfx: [["trail", 30, 20, 30, 4, EMBER]], ms: 120 },
      { head: [1, 0], vfx: [["burst", 30, 2, 3, EMBER]], recolor: HAIR, fx: [["star", 26, -4, FLASH]], ms: 360 },
      { blink: 1, ms: 240 },
    ] },
  };

  BIRDS[NAME] = GK.bird("gypohierax");
  HEADS[NAME] = { rows: [
    "..R.R.R..", "..RRRRR..", ".wwwwwww.", ".wwwookbb", ".wwwwoobB", "...wHw...",
  ], pal: { R: "#d83a2a", w: "#ece8e4", o: "#f0a050", k: INK, b: "#e8dcb0", B: INK, H: "#ece8e4" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
