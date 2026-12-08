// Era IV. The Gold Chain Kingpin's own clips: everything is a show. The shades never come off unless
// something goes wrong; the grill, the rings and the medallion flash, and money goes everywhere.
{
  const NAME = "Gold Chain Kingpin";
  const { BRASS, FLASH, WHITE, SMOKE, SMOKE2, RED, CASH, CASH2, GOLD, INK, P, flash, shot, shell, smoke, bills, coins, hand, bang } = GK;
  const GOLD2 = "#fff0a0", GOLDD = "#a07a24", FACE = "#6a7486", SKIN = "#7e5636", GLASS = "#2e6a3a", SCREEN = "#9ae8f4";
  const GRIN = { recolor: { Z: "#fff6c8" } };

  // The lower pistol and the arm across the coat go, and the hand comes free.
  const FREE = [{ chars: "a", rows: [19, 19], cols: [6, 17], to: "c" }, { chars: "PQHV", rows: [19, 23], cols: [17, 26] }];
  const LH = (x, y) => hand(6, 12, x, y, "velvetArm", "leather", FREE);
  const MED = (dy, dx = 0) => ({ moves: [{ chars: "M", rows: [15, 17], cols: [12, 15], dx, dy, to: "c" }] });
  // The shades off the face (they leave his own eye behind) or slid down the beak.
  const SHADES = (dy, dx = 0) => ({ moves: [{ chars: "SZ", rows: [5, 5], cols: [13, 18], dx, dy }], vfx: [["dots", FACE, 13, 5, 14, 5, 15, 5, 18, 5], ["dots", WHITE, 16, 5], ["dots", INK, 17, 5]] });
  const peace = (x, y) => ["dots", SKIN, x - 1, y - 2, x, y - 1, x + 1, y - 1, x + 2, y - 2];

  // Attack: both gold pistols, one after the other, the brass flying; then a glint runs down each.
  ACTIONS[NAME] = [
    { gear: [0, -1], ...GRIN, ms: 140 },
    { vfx: [...flash(30, 14), shot(32, 14, 46), shell(22, 11)], ms: 60 },
    { vfx: [...flash(27, 19), shot(29, 19, 44), shot(36, 14, 56), shell(19, 16)], ms: 60 },
    { vfx: [...flash(30, 14), shot(32, 14, 50), shot(32, 19, 54), shell(23, 9), shell(20, 14)], ms: 60 },
    { vfx: [...flash(27, 19), shot(29, 19, 48), shot(40, 14, 60), shell(21, 13), shell(24, 8)], ms: 60 },
    { vfx: [...flash(30, 14), shot(32, 14, 52), shot(36, 19, 60), shell(22, 18), shell(25, 12)], ms: 60 },
    { vfx: [smoke(31, 14), smoke(28, 19), ["dots", BRASS, 21, 35, 23, 35, 25, 34, 20, 34]], ms: 160 },
    { ...GRIN, fx: [["star", 28, 11]], vfx: [["dots", BRASS, 21, 35, 23, 35, 25, 35, 20, 35]], ms: 170 },
    { ...GRIN, fx: [["star", 25, 16]], ms: 170 },
    { gear: [0, -1], ms: 300 },
  ];

  // Running: one hand up, flashing the rings.
  RUN[NAME] = { back: { rows: [27, 35], cols: [5, 12] }, front: { rows: [27, 35], cols: [13, 20] }, top: 22, dust: [7, 18], extra: LH(4, 9) };

  // Done: he makes it rain. Bills flicked off a stack, all over the place.
  DONE[NAME] = [
    P(LH(13, 8), { vfx: bills(13, 6), ms: 160 }),
    P(LH(15, 4), GRIN, { vfx: bills(15, 2, 20, -2), ms: 140 }),
    P(LH(13, 6), { vfx: bills(13, 4, 23, 3, 8, 0), ms: 140 }),
    P(LH(15, 4), GRIN, { vfx: bills(15, 2, 25, 9, 5, 6, 18, -4), ms: 140 }),
    P(LH(13, 8), { vfx: bills(26, 17, 3, 14, 21, 4), ms: 160 }),
    { ...GRIN, vfx: bills(27, 26, 2, 23, 22, 14), ms: 180 },
    { vfx: bills(27, 33, 2, 33, 23, 24), fx: [["star", 19, 4]], ms: 300 },
    { vfx: bills(27, 33, 2, 33, 23, 33), ms: 300 },
  ];

  // Sleep: chin down into the fur collar, shades on; the medallion rises and falls with each snore.
  SLEEP[NAME] = [
    { head: [0, 1], band: 1, fx: [["zs", 23, -3]], ms: 1400 },
    { head: [0, 1], band: 1, ...MED(-1), fx: [["zs", 23, -3], ["z", 26, -8]], ms: 1400 },
    { head: [0, 1], ms: 700 },
  ];

  // Approval: the grill flashes gold, and so does the "!".
  APPROVAL[NAME] = [
    { ...GRIN, fx: [["star", 19, 7]], ms: 160 },
    { ...GRIN, vfx: [bang(24, -7, GOLD)], lamp: { x: 19, y: 7, r: 7, c: "#ffd25a" }, ms: 300 },
    { vfx: [bang(24, -7, GOLD2)], ms: 300 },
    { ...GRIN, fx: [["spark", 20, 7]], vfx: [bang(24, -7, GOLD)], ms: 160 },
  ];

  // Search: the shades slide down his beak and he sweeps the dark with his phone's light.
  const phoneAt = (x, y) => [["dots", INK, x, y, x + 1, y, x, y + 1, x + 1, y + 1, x, y + 2, x + 1, y + 2], ["dots", SCREEN, x + 1, y]];
  const beam = (x, y, dy) => ["dots", "#cfeef4", x + 3, y + dy, x + 5, y + dy * 2, x + 7, y + dy * 3, x + 4, y + dy + 1, x + 6, y + dy * 2 + 1];
  SEARCH[NAME] = [
    P(LH(23, 11), SHADES(1), { vfx: phoneAt(24, 9), ms: 200 }),
    P(LH(23, 11), SHADES(1), { head: [1, 0], vfx: [...phoneAt(24, 9), beam(24, 9, -1)], lamp: { x: 28, y: 7, r: 8, c: "#bfefff" }, ms: 260 }),
    P(LH(23, 11), SHADES(1), { head: [1, 1], vfx: [...phoneAt(24, 9), beam(24, 9, 0)], lamp: { x: 29, y: 9, r: 8, c: "#bfefff" }, ms: 260 }),
    P(LH(23, 11), SHADES(1), { head: [1, 1], vfx: [...phoneAt(24, 9), beam(24, 9, 1)], lamp: { x: 29, y: 12, r: 8, c: "#bfefff" }, ms: 260 }),
    P(LH(23, 11), { vfx: phoneAt(24, 9), fx: [["bang", 18, -6, GOLD]], ms: 360 }),
  ];

  // Fail: the medallion snaps off its chain, drops, and lands between his sneakers. Head down.
  FAIL[NAME] = [
    { ...MED(2), fx: [["spark", 13, 13]], ms: 120 },
    { ...MED(8), ms: 110 },
    { ...MED(14, 1), head: [0, 1], ms: 110 },
    { ...MED(17, 1), head: [0, 1], vfx: [["dots", GOLD2, 12, 33, 16, 33]], ms: 140 },
    { ...MED(16, 1), head: [0, 2], ms: 100 },
    { ...MED(17, 1), head: [0, 2], band: 1, ms: 800 },
    { ...MED(17, 1), head: [0, 2], band: 1, ...SHADES(1), ms: 700 },
  ];

  // Hello: the peace sign, up by the cap.
  HELLO[NAME] = [
    P(LH(5, 6), { head: [1, 0], ms: 160 }),
    P(LH(4, 4), { head: [1, 0], vfx: [peace(4, 4)], ...GRIN, ms: 240 }),
    P(LH(4, 4), { head: [1, 0], vfx: [peace(4, 4)], fx: [["star", 19, 6]], ms: 240 }),
    P(LH(5, 6), { head: [1, 0], ms: 160 }), { ms: 400 },
  ];

  const phone = (k) => [...pix(17, 9, ["kkk", k ? "sws" : "wss", "sss", k ? "wss" : "sws", "kkk"], { k: INK, s: SCREEN, w: WHITE })];
  const bottle = (x, y) => pix(x, y, ["gg", "gg", "GG", "GG", "GG", "GG"], { g: GOLD, G: GLASS });
  const flip = (open) => open ? pix(15, 4, ["k.", "k.", "kk", "ks", "kk", "kk", "kk"], { k: INK, s: SCREEN }) : pix(15, 7, ["k.", "kk", "kk", "kk"], { k: INK });
  const stacks = (n) => { const out = []; [3, 5, 7, 9].slice(0, n).forEach((h, i) => { for (let j = 0; j < h; j++) out.push(["dots", j % 2 ? GOLD : GOLDD, 22 + i * 3, 35 - j, 23 + i * 3, 35 - j]); }); return out; };
  const car = (x) => pix(x, 29, ["..gggg..", ".gwwwwg.", "gggggggg", "gkggggkg", ".k....k."], { g: GOLD, w: "#2a2a30", k: INK });
  const SIGN = [[23, 29], [24, 28], [25, 29], [26, 28], [27, 29], [28, 28], [29, 29], [30, 28]];
  const paper = pix(22, 26, ["wwwwwwwwww", "wwwwwwwwww", "wwwwwwwwww", "wwwwwwwwww", "wwwwwwwwww"], { w: "#e2e2e8" });

  UNIQUE[NAME] = {
    // Thinking: knuckles under the beak, a big ring catching the light now and then.
    think: { loop: true, frames: [
      P(LH(19, 10), { vfx: [["dots", GOLD, 20, 10]], ms: 400 }),
      P(LH(19, 10), { vfx: [["dots", GOLD2, 20, 10]], fx: [["star", 21, 8]], ms: 160 }),
      P(LH(19, 10), { head: [0, -1], vfx: [["dots", GOLD, 20, 10]], ms: 500 }),
      P(LH(18, 10), { vfx: [["dots", GOLD, 19, 10]], ms: 300 }),
    ] },
    // Reading: scrolling his phone, the screen lighting the shades.
    read: { loop: true, frames: [
      P(LH(17, 13), { head: [0, 1], vfx: phone(0), lamp: { x: 18, y: 10, r: 5, c: "#bfefff" }, ms: 400 }),
      P(LH(17, 13), { head: [0, 1], vfx: phone(1), lamp: { x: 18, y: 10, r: 5, c: "#bfefff" }, ms: 400 }),
      P(LH(17, 13), { head: [0, 1], vfx: phone(0), ...GRIN, ms: 300 }),
    ] },
    // Asking: he flips a gold coin and lets it decide.
    question: { loop: true, frames: [
      P(LH(21, 12), { vfx: [coins(22, 11)], ms: 160 }),
      P(LH(21, 11), { vfx: [coins(22, 4, 22, 5)], ms: 120 }),
      P(LH(21, 11), { head: [0, -1], vfx: [coins(22, -2, 23, -2)], fx: [["ask", 26, -6, GOLD]], ms: 160 }),
      P(LH(21, 11), { head: [0, -1], vfx: [coins(22, 4, 22, 5)], fx: [["ask", 26, -6, GOLD]], ms: 120 }),
      P(LH(21, 12), { vfx: [coins(22, 11)], fx: [["ask", 26, -6, GOLD]], ms: 600 }),
    ] },
    // Listening: a hand behind the ear, the gold earring swinging.
    listen: { loop: true, frames: [
      P(LH(8, 5), { head: [-1, 0], vfx: [["arc", 7, 6, 3, 150, 210, SMOKE, 1]], ms: 260 }),
      P(LH(8, 5), { head: [-1, 0], recolor: { Z: GOLD2 }, vfx: [["arc", 7, 6, 4, 150, 210, SMOKE2, 1]], ms: 260 }),
      P(LH(8, 5), { head: [-1, 1], ms: 400 }),
    ] },
    // Speaking: every word flashes the grill.
    speak: { loop: true, frames: [
      { ...GRIN, fx: [["talk", 22, -6, GOLD]], ms: 150 },
      { fx: [["talk", 22, -6, WHITE]], ms: 130 },
      { ...GRIN, fx: [["talk", 22, -6, GOLD], ["star", 19, 6]], ms: 150 },
      { ms: 300 },
    ] },
    // Dancing: a shoulder shimmy, the medallion swinging the other way.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => ({
      dx: [0, 1, 0, -1][k], ...MED(0, [0, -1, 0, 1][k]), ...(k % 2 ? GRIN : {}),
      fx: k === 1 ? [["note", 25, -5, GOLD]] : k === 3 ? [["star", 14, 14]] : [], ms: 200,
    })) },
    // Swallowing: the cork pops off a gold-topped bottle, and he drinks from it.
    swallow: { loop: false, frames: [
      P(LH(20, 12), { vfx: bottle(21, 6), ms: 240 }),
      P(LH(20, 12), { vfx: [...bottle(21, 6), ["dots", GOLD, 22, 2], ["dots", WHITE, 21, 4, 23, 3, 22, 5]], fx: [["bang", 26, -6, GOLD]], ms: 160 }),
      P(LH(21, 8), { head: [0, -1], vfx: [...bottle(22, 2), ["dots", WHITE, 24, 1, 25, 0]], ms: 420 }),
      P(LH(20, 12), { vfx: bottle(21, 6), ms: 200 }),
      { band: 1, ...GRIN, ms: 300 }, { ms: 300 },
    ] },
    // Preening: he polishes the medallion with his sleeve until it shines.
    preen: { loop: false, frames: [
      P(LH(12, 15), { head: [0, 1], ms: 160 }),
      P(LH(14, 16), { head: [0, 1], ms: 140 }),
      P(LH(12, 15), { head: [0, 1], ms: 140 }),
      P(LH(14, 16), { head: [0, 1], ms: 140 }),
      { recolor: { M: GOLD2 }, fx: [["star", 13, 13]], ms: 300 },
      { ...GRIN, ms: 400 },
    ] },
    // Startled: the shades jump off his face, and for once you see his eyes. He puts them right back.
    startle: { loop: false, frames: [
      { ...SHADES(-6), dy: -2, fx: [["bang", 10, -8, FLASH]], ms: 120 },
      { ...SHADES(-9), dy: -1, fx: [["bang", 10, -8, FLASH]], ms: 160 },
      { ...SHADES(-5), ms: 140 },
      P(LH(15, 5), SHADES(-1), { ms: 160 }),
      P(LH(15, 5), { ms: 200 }),
      { ...GRIN, ms: 400 },
    ] },
    // Basking: leaning back, a hand behind the head, the sun crossing the shades.
    sun: { loop: true, frames: [13, 14, 15, 16, 17, 18].map((x, k) => P(LH(9, 2), {
      head: [0, -1], vfx: [["dots", WHITE, x, 5]], ...(k === 5 ? GRIN : {}), lamp: { x: 20, y: -4, r: 10, c: "#ffe08a" }, ms: k === 5 ? 500 : 260,
    })) },
    // Threatening: both pistols up and turned, gold flashing down them, the grill bared.
    threat: { loop: true, frames: [
      { gear: [0, -2], ...GRIN, ms: 300 },
      { gear: [0, -2], recolor: { Z: "#fff6c8", P: GOLD2 }, fx: [["star", 27, 10], ["vein", 22, -7, RED]], ms: 140 },
      { gear: [0, -2], recolor: { Z: "#fff6c8", Q: GOLD2 }, fx: [["star", 24, 15]], ms: 140 },
      { gear: [0, -1], ...GRIN, ms: 360 },
    ] },
    // Gaping: a yawn that shows every gold tooth.
    gape: { loop: true, frames: [
      { head: [0, -1], ms: 300 },
      { head: [0, -1], moves: [{ chars: "ZbB", rows: [7, 8], cols: [18, 23], dy: 1 }], vfx: [["dots", INK, 20, 7, 21, 7], ["dots", GOLD2, 18, 7, 19, 7]], ms: 500 },
      { head: [0, -1], moves: [{ chars: "ZbB", rows: [7, 8], cols: [18, 23], dy: 1 }], vfx: [["dots", INK, 20, 7, 21, 7], ["dots", GOLD2, 18, 7, 19, 7]], fx: [["star", 18, 4]], ms: 300 },
      { ms: 500 },
    ] },
    // Taking off: bills fluttering down from where he was.
    fly: { loop: true, frames: GK.rise(bills(4, 30, 20, 32)).map((f) => P(LH(4, 9), f)) },
    // Editing: he signs a contract with a gold pen, with a flourish at the end.
    edit: { loop: true, frames: [2, 4, 6, 8].map((n, k) => P(LH(SIGN[n - 1][0], 24), {
      head: [1, 1], vfx: [...paper, ["dots", GOLD, ...SIGN.slice(0, n).flat()], ["dots", GOLD2, SIGN[n - 1][0], 25, SIGN[n - 1][0], 26]], ms: k === 3 ? 360 : 220,
    })) },
    // Planning: stacks of gold coins set out, each taller than the last.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => P(LH(19 + n * 3, 34 - [3, 5, 7, 9][n - 1]), {
      head: [1, 2], vfx: stacks(n), ...(k === 4 ? GRIN : {}), fx: k === 4 ? [["star", 32, 24]] : [], ms: k === 3 ? 420 : 280,
    })) },
    // A helper: a snap of the fingers, and a gold car rolls out and away.
    subagent: { loop: true, frames: [
      P(LH(14, 8), { head: [1, 0], fx: [["spark", 15, 6, GOLD]], ms: 220 }),
      { head: [1, 0], vfx: car(-4), ms: 140 },
      { head: [1, 0], vfx: [...car(5), ["dots", SMOKE2, 2, 32]], ms: 120 },
      { head: [1, 0], vfx: [...car(14), smoke(11, 32)], ms: 120 },
      { head: [1, 0], vfx: [...car(23), smoke(20, 32)], ms: 120 },
      { vfx: [smoke(29, 32, 2)], ms: 200 }, { ms: 300 },
    ] },
    // The web: an old gold flip phone. It flips open, the call goes out, and the answer is money.
    web: { loop: true, frames: [
      P(LH(14, 10), { head: [-1, 0], vfx: flip(false), ms: 220 }),
      P(LH(14, 10), { head: [-1, 0], vfx: flip(true), ms: 160 }),
      P(LH(14, 10), { head: [-1, 0], vfx: [...flip(true), ["arc", 24, 0, 3, -50, 50, SMOKE, 1]], ms: 180 }),
      P(LH(14, 10), { head: [-1, 0], vfx: [...flip(true), ["arc", 26, 0, 5, -50, 50, SMOKE2, 1]], ms: 180 }),
      P(LH(14, 10), { head: [-1, 1], ...GRIN, vfx: [...flip(true), coins(29, -2, 31, 0, 30, 3)], fx: [["star", 30, -6, GOLD]], ms: 360 }),
      { ms: 240 },
    ] },
  };

  BIRDS[NAME] = GK.bird("gyps-africanus");
  HEADS[NAME] = { rows: [
    "..RRRR...", ".RRRRRR..", "RRffffff.", ".fZSSZbb.", ".ffffZbbB", "...FHF...",
  ], pal: { R: "#d83a2a", f: "#6a7486", Z: GOLD, S: "#0e0e12", b: "#2b2a33", B: "#3e3632", F: "#e6e6ec", H: "#e6e6ec" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
