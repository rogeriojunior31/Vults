// Era III. The Weeping Banshee's own clips: a grieving shade that never touches the ground. Her
// power is her voice (the arcs are the wail) and her thinness: she fades, flickers and drifts where
// the others step. Everything she does is soft until she screams.
{
  const NAME = "Weeping Banshee";
  const GF = "#6af0c8", GF2 = "#d2fff2", GFD = "#24a088", GFX = "#145a50";
  const BONE = "#d4ccb2", PALE = "#d6dfe9", MIST = "#98a5b8", INK = "#120e14", WAX = "#ece4cc", FLAME = "#fbb43a", PLUM = "#55285e";

  const DIM = { n: "#56606e", a: "#6e7a8a", s: "#6e7a8a", S: "#4a5462", m: "#4a5464", w: "#9a9aa4", W: "#6a6a74", h: "#8a826c", y: "#8a7c50", b: "#8a7c50", B: "#3a3630" };
  const GONE = { n: "#2c333e", a: "#343c48", s: "#343c48", S: "#262c36", m: "#232a34", w: "#4e4e58", W: "#383842", h: "#4a4538", y: "#4a4430", b: "#4a4430", B: "#26231f" };
  const HEM = (dx) => ({ hem: { rows: [27, 33], dx } });
  const CREST = { moves: [{ chars: "wW", rows: [1, 14], cols: [0, 9], dx: -1, to: "w" }] };
  const UP = { moves: [{ chars: "wW", rows: [0, 9], cols: [0, 12], dy: -1, to: "w" }] };
  const JAW = { moves: [{ chars: "bB", rows: [7, 8], cols: [21, 26], dy: 1 }] };
  const wail = (r, c, r2, c2, x = 24) => [["arc", x, 6, r, -55, 55, c, 1], ...(r2 ? [["arc", x, 6, r2, -45, 45, c2, 1]] : [])];
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // Her bony hand out of the sleeve, the fingers long.
  const FINGERS = ["h.h.h", "hhhh.", ".hh.."];
  const BH = (x, y) => ({ drop: { chars: "h", rows: [14, 17], cols: [24, 29] }, draw: [["arm", 24, 15, x + 1, y + 2, "bone"]], vfx: pix(x - 1, y - 1, FINGERS, { h: BONE }) });
  const mist = (...xy) => ["dots", MIST, ...xy];

  // Attack: the scream. She throws her head back, her crest streams, and the wail leaves her as rings
  // that travel and break against whatever is in front of her, shattering it into cold shards.
  ACTIONS[NAME] = [
    { ...HEM(-1), head: [0, -1], ms: 200 },
    { ...CREST, ...HEM(-1), ...JAW, head: [1, -1], recolor: { e: GF2 }, glow: 1, vfx: wail(3, GF2), ms: 110 },
    { ...CREST, ...HEM(1), ...JAW, head: [1, -1], recolor: { e: "#ffffff" }, glow: 1, vfx: [...wail(5, GF, 3, GF2), ["arc", 32, 6, 4, -40, 40, GF2, 2]], ms: 90 },
    { ...CREST, ...HEM(1), ...JAW, head: [1, -1], recolor: { e: "#ffffff" }, glow: 1, vfx: [...wail(4, GF2), ["arc", 38, 6, 6, -40, 40, GF, 2], ["arc", 32, 6, 4, -40, 40, GFD, 1]], ms: 90 },
    { ...CREST, ...HEM(-1), ...JAW, head: [1, -1], recolor: { e: GF2 }, glow: 1, vfx: [["arc", 46, 6, 8, -40, 40, GF, 2], ["arc", 40, 6, 6, -40, 40, GFD, 1]], ms: 90 },
    { ...CREST, ...HEM(-1), head: [1, -1], vfx: [["arc", 54, 6, 9, -40, 40, GF2, 2], ["arc", 48, 6, 7, -40, 40, GFD, 1]], ms: 90 },
    { ...HEM(1), head: [1, -1], vfx: [["burst", 58, 8, 5, GF2], ["dots", GF, 54, 2, 61, 4, 56, 13, 62, 12]], ms: 110 },
    { ...HEM(1), vfx: [["dots", GF2, 52, 0, 63, 3, 55, 16, 62, 15], ["dots", GFD, 57, 6, 60, 10]], ms: 130 },
    { vfx: [["dots", GFD, 51, 4, 63, 8, 54, 22, 60, 24], ["dots", GFX, 56, 28, 61, 31]], ms: 150 },
    { recolor: DIM, ms: 220 }, { ms: 360 },
  ];

  // Running: she does not run, she glides; the hem streams behind her and mist is her dust.
  RUN[NAME] = { back: { rows: [28, 33], cols: [4, 12] }, front: { rows: [28, 33], cols: [13, 23] }, hem: [27, 33], top: 20, dust: [6, 18] };

  // Done: she lets go. A small light rises out of her cupped hand and drifts up and away; she shuts
  // her eyes, at peace for a moment.
  DONE[NAME] = [
    P(BH(25, 12), { head: [0, 1], vfx: [["dots", GF2, 26, 10]], ms: 260 }),
    P(BH(25, 12), { head: [0, 0], recolor: { e: GF2 }, vfx: [["dots", GF, 25, 8, 27, 8, 26, 7, 26, 9], ["dots", "#ffffff", 26, 8]], lamp: { x: 26, y: 8, r: 8, c: GF }, ms: 260 }),
    P(BH(25, 12), { head: [0, -1], blink: 1, vfx: [["dots", GF, 27, 3, 29, 3, 28, 2, 28, 4], ["dots", "#ffffff", 28, 3]], lamp: { x: 28, y: 3, r: 8, c: GF }, ms: 280 }),
    { head: [0, -1], blink: 1, vfx: [["dots", GF, 30, -3, 31, -4], ["dots", GF2, 30, -4]], ms: 300 },
    { head: [0, -1], blink: 1, vfx: [["dots", GFD, 32, -7]], ms: 300 },
    { blink: 1, ms: 300 }, { ms: 400 },
  ];

  // Sleep: she sinks low and thins out, her head bowed; her "z" is a breath of mist.
  SLEEP[NAME] = [
    { dy: 1, head: [0, 2], band: 1, blink: 1, recolor: DIM, fx: [["zs", 18, -2, PALE]], ms: 1400 },
    { dy: 2, head: [0, 2], band: 1, blink: 1, recolor: DIM, fx: [["zs", 18, -2, PALE], ["z", 21, -7, MIST]], ms: 1400 },
    { dy: 1, head: [0, 2], blink: 1, recolor: DIM, ms: 700 },
  ];

  // Approval: her crest stands straight up, one short sharp cry, and a "!" of ghost-fire hangs there.
  const BANG = (y, c) => ["dots", c, 17, y, 18, y, 17, y + 1, 18, y + 1, 17, y + 2, 18, y + 2, 17, y + 3, 18, y + 3, 17, y + 5, 18, y + 5, 17, y + 6, 18, y + 6];
  APPROVAL[NAME] = [
    { ...UP, recolor: { e: GF2 }, glow: 1, vfx: wail(3, GF2), ms: 110 },
    { ...UP, recolor: { e: GF2 }, glow: 1, vfx: [BANG(-8, GF), ...wail(5, GFD)], lamp: { x: 17, y: -4, r: 8, c: GF }, ms: 280 },
    { ...UP, head: [1, 0], recolor: { e: GF2 }, glow: 1, vfx: [BANG(-8, GF2)], lamp: { x: 17, y: -4, r: 8, c: GF }, ms: 280 },
    { ...UP, head: [1, 0], recolor: { e: GF2 }, vfx: [BANG(-8, GF)], ms: 280 },
    { head: [1, 0], blink: 1, vfx: [BANG(-8, GFD)], ms: 140 },
  ];

  // Search: she phases forward to look: gone from here, there a step ahead, peering; then back.
  SEARCH[NAME] = [
    { head: [1, 1], ms: 240 },
    { head: [1, 1], recolor: DIM, ms: 90 },
    { head: [1, 1], recolor: GONE, ms: 90 },
    { dx: 3, head: [1, 1], recolor: DIM, vfx: [mist(3, 20, 6, 26, 4, 30)], ms: 90 },
    { dx: 3, head: [2, 1], recolor: { e: GF2 }, ms: 360 },
    { dx: 3, head: [2, 1], blink: 1, ms: 120 },
    { dx: 3, head: [2, 1], recolor: { e: "#ffffff" }, glow: 1, fx: [["bang", 20, -6, GF]], ms: 360 },
    { dx: 1, recolor: DIM, ms: 90 }, { ms: 260 },
  ];

  // Fail: she weeps. Tears of ghost-fire run from her eye and fall, and she fades.
  FAIL[NAME] = [
    { head: [0, 1], recolor: { e: GFD }, vfx: [["dots", GF, 17, 8]], ms: 260 },
    { head: [0, 1], recolor: { e: GFD }, vfx: [["dots", GF, 17, 10, 16, 9], ["dots", GFD, 17, 8]], ms: 220 },
    { head: [0, 2], band: 1, recolor: { ...DIM, e: GFD }, vfx: [["dots", GF, 17, 14, 16, 12], ["dots", GFD, 17, 10]], ms: 260 },
    { head: [0, 2], band: 1, recolor: { ...DIM, e: GFD }, vfx: [["dots", GF, 17, 20, 16, 17], ["dots", GFD, 17, 9]], ms: 700 },
    { head: [0, 2], band: 1, blink: 1, recolor: GONE, vfx: [["dots", GFD, 17, 27, 16, 24]], ms: 300 },
    { head: [0, 2], band: 1, recolor: DIM, vfx: [["dots", GFX, 16, 34, 18, 34]], ms: 700 },
  ];

  // Hello: the long bony fingers lift and wave; her crest stirs.
  HELLO[NAME] = [
    P(BH(27, 3), { ...HEM(1), head: [1, 0], ms: 160 }),
    P(BH(29, 3), { ...HEM(1), ...CREST, head: [1, 0], ms: 160 }),
    P(BH(27, 3), { ...HEM(-1), head: [1, 0], ms: 160 }),
    P(BH(29, 3), { ...HEM(-1), ...CREST, head: [1, 0], ms: 160 }),
    P(BH(27, 3), { head: [1, 0], blink: 1, ms: 160 }),
    { ms: 400 },
  ];

  // Small things of hers: a letter edged in black, a candle, a fogged pane, three cards, moths.
  const letter = (k) => pix(26, 11, ["kkkkkk", "kppppk", "kpllpk", "kp" + (k ? "ll" : "lp") + "pk", "kkkkkk"], { k: INK, p: PALE, l: MIST });
  const candle = (k) => [...pix(26, 10, ["w", "w", "w", "w"], { w: WAX }), ["dots", FLAME, 26, 8 + (k % 2)], ["dots", "#fff1a8", 26, 9]];
  const pane = (n) => [...pix(26, 9, ["ggggggg", "g.....g", "g.....g", "g.....g", "ggggggg"], { g: "#4a5462" }),
    ["dots", PALE, ...[[], [27, 11, 28, 12], [27, 11, 28, 12, 29, 11], [27, 11, 28, 12, 29, 11, 30, 12, 31, 11]][n]]];
  const cards = (n) => [0, 1, 2].flatMap((i) => pix(24 + i * 3, 18, ["cc", "cc", "cc"], { c: i < n ? PALE : PLUM }).concat(i < n ? [["dots", GF, 24 + i * 3, 19 + (i % 2)]] : []));
  const moth = (x, y, up, c = GF) => pix(x, y, up ? ["m.m", ".m."] : ["mmm", ".m."], { m: c });

  UNIQUE[NAME] = {
    // Thinking: a fingertip to her beak; she drifts up and down while her crest floats.
    think: { loop: true, frames: [
      P(BH(23, 10), { ...HEM(1), dy: 0, ms: 300 }),
      P(BH(23, 10), { ...HEM(1), ...CREST, dy: -1, head: [0, -1], ms: 300 }),
      P(BH(23, 10), { ...HEM(-1), ...CREST, dy: -1, head: [0, -1], vfx: [mist(14, -2, 12, -4)], ms: 300 }),
      P(BH(23, 10), { ...HEM(-1), dy: 0, blink: 1, ms: 160 }),
    ] },
    // Reading: a letter edged in black, read again and again.
    read: { loop: true, frames: [
      P(BH(27, 16), { head: [1, 2], vfx: letter(0), ms: 600 }),
      P(BH(27, 16), { head: [1, 2], vfx: letter(1), ms: 600 }),
      P(BH(27, 16), { head: [1, 2], blink: 1, vfx: [...letter(1), ["dots", GF, 17, 9]], ms: 200 }),
    ] },
    // Asking: her head tilts and the tip of her crest curls into a "?".
    question: { loop: true, frames: [
      { head: [1, 1], ...CREST, fx: [["ask", 5, -6, MIST]], ms: 220 },
      { head: [1, 1], ...CREST, recolor: { e: GF2 }, fx: [["ask", 5, -7, GF]], ms: 480 },
      { head: [1, 1], blink: 1, fx: [["ask", 5, -7, GFD]], ms: 140 },
    ] },
    // Listening: her crest lifts like ears and her eyes widen as the sound comes to her.
    listen: { loop: true, frames: [
      { ...UP, head: [1, 0], vfx: [["arc", 35, 6, 5, 150, 210, GFD, 1]], ms: 240 },
      { ...UP, head: [1, 0], recolor: { e: GF2 }, vfx: [["arc", 35, 6, 5, 150, 210, GFD, 1], ["arc", 35, 6, 2, 155, 205, GF, 1]], ms: 240 },
      { ...UP, head: [1, 0], recolor: { e: GF2 }, glow: 1, ms: 400 },
      { head: [1, 0], blink: 1, ms: 120 },
    ] },
    // Speaking: she speaks in a low keen; small rings leave her open beak with each word.
    speak: { loop: true, frames: [
      { ...JAW, vfx: wail(2, GF), ms: 150 },
      { vfx: wail(3, GFD), ms: 130 },
      { ...JAW, vfx: wail(2, GF2), ms: 150 },
      { blink: 1, ms: 110 }, { ms: 300 },
    ] },
    // Dancing: she turns slowly in the air, the hem and crest swinging, a ring of mist round her.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => ({
      ...HEM(k % 2 ? 1 : -1), ...(k % 2 ? CREST : {}), dy: [0, -1, -2, -1][k], dx: [0, 1, 0, -1][k],
      vfx: [["ring", 13, 33, 9, 2, k % 2 ? MIST : GFD, true]], ms: 220,
    })) },
    // Swallowing: she draws a thread of mist in through her beak and grows solid for a moment.
    swallow: { loop: false, frames: [
      { recolor: DIM, vfx: [mist(32, 4, 31, 6, 30, 5)], ms: 200 },
      { recolor: DIM, ...JAW, vfx: [mist(28, 6, 27, 7)], ms: 180 },
      { ...JAW, vfx: [mist(25, 7)], ms: 160 },
      { band: 1, recolor: { e: GF2 }, glow: 1, ms: 220 },
      { recolor: { e: GF2 }, ms: 200 }, { blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Preening: she smooths her shroud down with her long fingers; loose wisps of it drift off.
    preen: { loop: false, frames: [
      P(BH(24, 19), { head: [0, 1], ms: 200 }),
      P(BH(22, 23), { head: [0, 1], vfx: [["dots", PALE, 25, 21, 27, 19]], ms: 180 }),
      P(BH(23, 27), { head: [0, 1], vfx: [["dots", PALE, 25, 25, 28, 23]], ms: 180 }),
      P(BH(22, 30), { head: [0, 1], ...HEM(1), vfx: [["dots", PALE, 25, 29, 27, 27]], ms: 180 }),
      { head: [0, 1], vfx: [["dots", MIST, 27, 31, 29, 28]], ms: 200 },
      { blink: 1, ms: 140 }, { ms: 400 },
    ] },
    // Startled: she flickers out and back in a step away, her crest standing up.
    startle: { loop: false, frames: [
      { recolor: GONE, fx: [["bang", 20, -7, GF]], ms: 90 },
      { dx: -2, ...UP, recolor: { e: "#ffffff" }, glow: 1, fx: [["bang", 20, -7, GF]], ms: 120 },
      { dx: -2, recolor: DIM, ms: 70 },
      { dx: -2, ...UP, recolor: { e: GF2 }, fx: [["bang", 20, -7, GF]], ms: 300 },
      { dx: -1, blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Basking: there is no sun for her; she keeps a vigil by one candle, her face lit from below.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => P(BH(26, 13), { head: [0, 1], blink: k === 3 ? 1 : 0, ...HEM(k % 2 ? 1 : -1), vfx: candle(k), lamp: { x: 26, y: 8, r: 9, c: "#ffb050" }, ms: 400 })) },
    // Threatening: she rises up to her full height, the shroud flares, her eyes go white and the wail
    // comes out wide and loud.
    threat: { loop: true, frames: [
      { ...CREST, ...HEM(1), ...JAW, dy: -2, head: [1, -1], recolor: { e: "#ffffff" }, glow: 1, vfx: wail(6, GF2, 3, GF), ms: 300 },
      { ...CREST, ...HEM(-1), ...JAW, dy: -2, dx: 1, head: [1, -1], recolor: { e: "#ffffff" }, glow: 1, vfx: wail(9, GF, 6, GF2), fx: [["vein", 20, -8, GF]], ms: 90 },
      { ...CREST, ...HEM(1), ...JAW, dy: -2, dx: -1, head: [1, -1], recolor: { e: "#ffffff" }, glow: 1, vfx: wail(9, GF, 6, GF2), fx: [["vein", 20, -8, GF]], ms: 90 },
      { ...CREST, ...HEM(-1), dy: -2, head: [1, -1], recolor: { e: GF2 }, glow: 1, vfx: wail(10, GFD, 7, GF), ms: 300 },
    ] },
    // Gaping: her beak opens wide on a silent wail; only one small ring comes out.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 300 },
      { ...JAW, head: [0, -1], blink: 1, ms: 300 },
      { ...JAW, head: [0, -1], blink: 1, vfx: [["ring", 28, 8, 1, 1, MIST, false]], ms: 280 },
      { head: [0, -1], vfx: [["ring", 30, 7, 2, 2, GFX, true]], ms: 240 },
      { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Taking off: she rises as she thins, her hem coming apart into mist; at the top she becomes the
    // Egyptian vulture (transform.js).
    fly: { loop: true, frames: [
      { ...HEM(1), vfx: [mist(8, 34, 16, 34)], ms: 180 },
      { ...HEM(-1), dy: -1, recolor: { m: "#4a5464" }, glow: 1, vfx: [mist(6, 35, 12, 36, 18, 35)], ms: 140 },
      { ...HEM(1), dy: -3, recolor: { m: "#343c48", e: GF2 }, glow: 1, vfx: [mist(7, 37, 14, 38, 20, 37)], ms: 140 },
      { ...HEM(-1), dy: -5, recolor: { m: "#232a34", e: GF2 }, glow: 1, vfx: [mist(9, 39, 16, 40)], ms: 160 },
      { dy: -6, recolor: { m: "#232a34" }, glow: 1, vfx: [["dots", GFD, 11, 41, 15, 42]], ms: 180 },
    ] },
    // Editing: she breathes on a cold pane until it fogs and writes in the fog with a fingertip.
    edit: { loop: true, frames: [
      P(BH(31, 14), { head: [1, 1], ...JAW, vfx: [...pane(0), mist(28, 10, 30, 11, 29, 12)], ms: 240 }),
      P(BH(28, 13), { head: [1, 1], vfx: pane(1), ms: 160 }),
      P(BH(30, 13), { head: [1, 1], vfx: pane(2), ms: 160 }),
      P(BH(32, 13), { head: [1, 1], vfx: pane(3), ms: 160 }),
      { head: [1, 1], blink: 1, vfx: pane(3), ms: 300 },
    ] },
    // Planning: three cards hang in the air before her and turn face up one by one.
    plan: { loop: true, frames: [0, 1, 2, 3, 3].map((n, k) => P(BH(23 + Math.min(n, 2) * 3, 14), { head: [1, 2], blink: k === 4 ? 1 : 0, recolor: n === 3 ? { e: GF2 } : {}, vfx: cards(n), ms: k === 3 ? 420 : 280 })) },
    // A helper: she opens her hand and two moths of ghost-fire flutter off it on her errand.
    subagent: { loop: true, frames: [
      P(BH(26, 12), { head: [1, 1], ms: 220 }),
      P(BH(26, 12), { head: [1, 1], recolor: { e: GF2 }, vfx: [...moth(25, 9, true), ...moth(28, 10, false, GFD)], ms: 160 }),
      P(BH(26, 12), { head: [1, 0], vfx: [...moth(26, 5, false), ...moth(30, 8, true, GFD)], ms: 140 }),
      { head: [1, 0], vfx: [...moth(28, 1, true), ...moth(31, 5, false, GFD)], ms: 140 },
      { head: [1, 0], vfx: [...moth(30, -3, false), ...moth(32, 1, true, GFD)], ms: 140 },
      { head: [1, 0], vfx: [["dots", GFX, 32, -6, 33, -2]], ms: 160 },
      { blink: 1, ms: 300 },
    ] },
    // The web: she sends one long cry out and waits; far away it echoes, and the echo comes back to her.
    web: { loop: true, frames: [
      { ...JAW, head: [1, -1], recolor: { e: GF2 }, vfx: wail(3, GF2), ms: 140 },
      { head: [1, -1], vfx: [["arc", 28, 6, 4, -40, 40, GF, 1]], ms: 120 },
      { head: [1, -1], vfx: [["arc", 31, 6, 5, -30, 30, GFD, 1]], ms: 120 },
      { head: [1, 0], ms: 300 },
      { head: [2, 0], recolor: { e: GF2 }, vfx: [["arc", 33, 6, 3, 150, 210, GFD, 1]], ms: 160 },
      { head: [2, 0], recolor: { e: GF2 }, glow: 1, vfx: [["arc", 30, 6, 2, 150, 210, GF, 1]], fx: [["star", 30, -3, GF2]], ms: 260 },
      { head: [1, 0], blink: 1, ms: 260 },
    ] },
  };

  // Her bird in the flight: the Egyptian vulture, pale, a trail of mist behind it.
  BIRDS[NAME] = {
    id: "neophron", edge: [GFD], essence: [PALE, GFD], trail: [MIST, PALE, GFD],
    colours: () => ({}),
    marks: () => {},
    aura: (nx, ny, w, f) => [["dots", MIST, ...scatter(nx, ny + 3, w / 2, 7, 5, f % 5)], ["dots", GFD, ...scatter(nx, ny + 2, w / 2 - 2, 5, 3, 60 + (f % 5))]],
  };
  HEADS[NAME] = { rows: [
    "ww.w.....", "wwwwyyy..", "wwwykeyy.", "wwwyyybbb", ".wwwyy.bB", "...wHw...",
  ], pal: { w: "#d6dfe9", y: "#cfbe72", k: INK, e: GF, b: "#cfbe72", B: "#3a3630", H: "#b4bfcd" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
