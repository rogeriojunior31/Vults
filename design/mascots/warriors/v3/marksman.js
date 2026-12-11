// Era IV. The Ridgeline Marksman's own clips: an alpine sharpshooter, patient as a mountain. Who he is,
// in every clip: one shot is enough (he waits, reads the wind, breathes out, and fires once); the
// mountain is always with him (snow on the hat brush, his breath clouding in the cold, the wind in the
// brush, which droops when he is down and stands when he is glad); his eye is the scope (it glints when
// he finds his mark). The long rifle stands upright at his side as his stance and goes to his shoulder
// only to be used (action, threat, startle, stumble); every other clip has it slung on his back ("bare"),
// and the clips that speak to you turn him three-quarters to you ("front"). His helpers are the
// mountain's own: a marmot spotter, an ibex who carries the ammunition and a chough who flies the wind
// flag.
{
  const NAME = "Ridgeline Marksman";
  const { BRASS, BRASS2, FLASH, WHITE, SMOKE, SMOKE2, RED, GOLD, INK, P, flash, shot, shell, smoke, bang } = GK;
  const SNOW = "#faf8f2", SNOW2 = "#d8d0b4", ICE = "#cfe6f2", BREATH = "#d8dce6", MOSS = "#617559", MOSS2 = "#8aa07a";
  const BRUSH = "#efe6c8", PAPER = "#e6d4b0", PAPERD = "#8a7050", STEEL = "#b8c0d0", WOODC = "#ab8456", HORN = "#86603a";
  const LENS = "#8ae0f0";

  const AIM = { side: "aim" }, BARE = { side: "bare" }, FRONT = { side: "front" };
  // His arms in the grey sleeves of his jacket, walnut gloves; `up` shows the palm.
  const LH = (x, y, up) => ({ drop: { chars: "jG", rows: [13, 20], cols: [4, 7] }, draw: [["sleeve", 7, 13, x, y, "slate", null, 1], ["glove", x, y, "walnut", up]] });
  const RH = (x, y, up) => ({ drop: { chars: "jG", rows: [13, 20], cols: [18, 22] }, draw: [["sleeve", 19, 13, x, y, "slate", null, 1], ["glove", x, y, "walnut", up]] });
  const RESTL = [6, 20], RESTR = [19, 20];
  const TAP = { rows: [28, 35], cols: [14, 19], dy: -3 };
  // The hat: lifted (d < 0) or pulled down over his eyes (d > 0); the brush alone, standing or drooping.
  const HAT = (d) => ({ moves: [{ chars: "UuZhr", rows: [0, 6], cols: [3, 20], dy: d }] });
  const BRUSHD = { moves: [{ chars: "Uu", rows: [0, 3], cols: [3, 11], dy: 1, dx: -1 }], recolor: { U: "#b4b4bc" } };
  const HATOFF = { drop: { chars: "UuZhr", rows: [0, 6], cols: [3, 20] } };
  const SHUT = { recolor: { e: "#efe6c8", i: "#efe6c8", k: "#efe6c8" } };
  // The wind in the brush: a tuft of it lifts off.
  const tuft = (k) => ["dots", BRUSH, 4 + k, 0, 6 + k, 0, 9 + k, 1];
  // His breath in the cold, a small cloud off the beak.
  const puff = (k = 0) => ["dots", BREATH, 24 + k, 9 - k, 25 + k, 8 - k, 26 + k, 9 - k, 25 + k, 10 - k];
  const flakes = (f, n = 6) => ["dots", SNOW, ...Array.from({ length: n }, (_, i) => [(i * 7 + 3) % 32, ((i * 11 + f * 3) % 40) - 7]).flat()];

  const F = ({ view, lh, rh, shut, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, shut ? SHUT : {}, rest);
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    if (typeof p === "number" || typeof q === "number") return Math.round((p ?? 0) + ((q ?? 0) - (p ?? 0)) * t);
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const go = (a, b, n, ms = 80) => Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / (n + 1);
    return F({ view: a.view, lh: mix(a.lh, b.lh, t, RESTL), rh: mix(a.rh, b.rh, t, RESTR), head: mix(a.head, b.head, t, [0, 0]),
      band: mix(a.band, b.band, t, 0) || undefined, shut: t < 0.5 ? a.shut : b.shut, ms });
  });
  const keys = (loop, ks) => {
    const out = [];
    ks.forEach((k, i) => {
      const prev = i ? ks[i - 1] : loop ? ks.at(-1) : null;
      if (prev && k.in) out.push(...go(prev, k, k.in, k.inMs));
      const { in: _n, inMs: _m, ...pose } = k;
      out.push(F(pose));
    });
    return { loop, frames: out };
  };

  // Attack: down on one knee, the rifle to his eye; the scope glints, he breathes out, and one shot goes
  // the length of the tile and strikes far off. He works the bolt (the case spins out) and stands.
  ACTIONS[NAME] = [
    { ms: 260 },
    { head: [0, 1], gear: [0, -1], ms: 120 },
    P(AIM, { ms: 220 }),
    P(AIM, { vfx: [["dots", WHITE, 22, 12, 21, 13, 23, 13], ["dots", "#ffffff", 22, 13]], ms: 120 }),
    P(AIM, { blink: 1, vfx: [["dots", BREATH, 25, 11, 26, 10, 27, 11]], ms: 420 }),
    P(AIM, { dx: -1, vfx: [...flash(30, 14, true), shot(33, 14, 63, BRASS2)], ms: 60 }),
    P(AIM, { dx: -1, vfx: [shot(34, 14, 63, BRASS2), ["burst", 61, 14, 3, FLASH], smoke(30, 14, 1)], ms: 70 }),
    P(AIM, { vfx: [smoke(31, 13, 2), ["dots", BRASS2, 60, 12, 62, 16, 59, 15], shell(17, 11)], ms: 120 }),
    P(AIM, { vfx: [smoke(32, 11, 2), shell(18, 8), ["dots", SMOKE2, 30, 13]], ms: 140 }),
    P(AIM, { vfx: [["dots", SMOKE, 33, 9, 34, 8, 33, 7], shell(19, 7)], ms: 160 }),
    P(AIM, { vfx: [["dots", SMOKE2, 34, 6, 35, 5], shell(20, 12)], ms: 220 }),
    P(AIM, { vfx: [shell(21, 25), ["dots", BRASS, 21, 26]], ms: 300 }),
    { head: [0, 1], ms: 140 },
    { ms: 500 },
  ];

  // Idle: the wind comes off the ridge and lifts a tuft of his hat brush; he turns his head into it,
  // breathes out a cloud, and settles the rifle.
  IDLE[NAME] = idleOf([
    { head: [0, -1], vfx: [tuft(1), ["dots", SMOKE, 0, 3, 1, 3, 2, 3, 6, 2, 7, 2]], ms: 260 },
    { head: [0, -1], vfx: [tuft(2), ["dots", SMOKE, 3, 3, 4, 3, 5, 3, 9, 2, 10, 2]], ms: 260 },
    { head: [0, -1], blink: 1, ms: 140 },
    { head: [0, -1], vfx: [puff(0)], ms: 300 },
    { vfx: [puff(1)], ms: 260 },
    { gear: [0, -1], ms: 160 }, { ms: 400 },
  ]);

  RUN[NAME] = { back: { rows: [22, 35], cols: [7, 12] }, front: { rows: [22, 35], cols: [13, 19] }, top: 21, dust: [8, 17] };

  // Done: the mark is down. The rifle on his back, he lifts his hat to it, nods once, and breathes out.
  DONE[NAME] = keys(false, [
    { view: BARE, ms: 200 },
    { view: BARE, rh: [14, 5], in: 1, ms: 160 },
    { view: BARE, rh: [14, 4], ...HAT(-2), ms: 360 },
    { view: BARE, rh: [14, 4], ...HAT(-2), head: [0, 1], fx: [["star", 22, 2, WHITE]], ms: 300 },
    { view: BARE, in: 1, vfx: [puff(0)], ms: 260 },
    { view: BARE, vfx: [puff(1)], ms: 500 },
  ]).frames;

  // Sleep: the hat pulled down over his eyes, arms folded; the snow settles on him.
  const FOLD = { lh: [17, 17], rh: [11, 17] };
  SLEEP[NAME] = [0, 1, 2].map((k) => F({ view: BARE, ...FOLD, ...HAT(2), shut: 1, head: [0, 1], band: k ? 1 : 0,
    vfx: [flakes(k, 5), ["dots", SNOW, 6, 1, 7, 1, 13, 2]], fx: k ? [["zs", 21, -3, ICE], ...(k > 1 ? [["z", 24, -8, SNOW]] : [])] : [], ms: k ? 1300 : 1000 }));

  // Approval: one shot. Turned to you, one finger up, and he waits; the "!" is brass.
  APPROVAL[NAME] = keys(true, [
    { view: FRONT, rh: [21, 9, 1], vfx: [bang(14, -8, BRASS)], ms: 420 },
    { view: FRONT, rh: [21, 9, 1], vfx: [bang(14, -8, FLASH), puff(-4)], ms: 260 },
    { view: FRONT, rh: [21, 9, 1], vfx: [bang(14, -8, BRASS)], ms: 420 },
    { view: FRONT, rh: [21, 9, 1], blink: 1, vfx: [bang(14, -8, BRASS)], ms: 120 },
  ]).frames;

  // Search: the brass spyglass to his eye, sweeping the peaks; it stops, its lens glints, he has it.
  const glass = (x, y) => pix(x, y, ["ZZZZZZZY", "zzzzzzzY"], { Z: "#e0b048", z: "#a87a24", Y: LENS });
  SEARCH[NAME] = keys(false, [
    { view: BARE, head: [1, 0], ms: 200 },
    { view: BARE, rh: [21, 11], head: [1, 0], in: 1, vfx: glass(17, 9), ms: 300 },
    { view: BARE, rh: [21, 10], head: [1, -1], vfx: glass(17, 8), ms: 300 },
    { view: BARE, rh: [21, 11], head: [1, 0], vfx: glass(17, 9), ms: 300 },
    { view: BARE, rh: [21, 11], head: [1, 0], glow: 1, vfx: [...glass(17, 9), ["dots", WHITE, 24, 9]], fx: [["bang", 10, -8, BRASS], ["star", 26, 7, WHITE]], ms: 420 },
    { view: BARE, in: 1, ms: 260 },
  ]).frames;

  // Fail: a clump of snow slides off a branch above him and lands on his hat; the brush droops, he
  // blinks, and his head drops.
  const clump = (x, y) => pix(x, y, [".ss.", "sSSs", ".ss."], { s: SNOW2, S: SNOW });
  FAIL[NAME] = [
    { vfx: clump(6, -8), ms: 200 },
    { vfx: clump(6, -4), ms: 90 },
    { vfx: [...clump(6, -1)], ms: 80 },
    P(BRUSHD, { head: [0, 1], vfx: [...clump(7, 1), ["dots", SNOW, 4, 2, 12, 3, 3, 6]], fx: [["bang", 14, -8, RED]], ms: 200 }),
    P(BRUSHD, { head: [0, 1], blink: 1, vfx: [...clump(7, 2), ["dots", SNOW, 4, 8, 13, 9]], ms: 160 }),
    P(BRUSHD, { head: [0, 2], band: 1, vfx: [...clump(7, 2), ["dots", SNOW, 4, 30, 13, 34]], fx: [["dizzy", 12, -6, SMOKE]], ms: 900 }),
  ];

  // Hello: turned to you, he lifts his hat off his head by the brim and sets it back, a cloud of breath.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 140 },
    { view: FRONT, rh: [12, 5], in: 1, ms: 100 },
    { view: FRONT, rh: [12, 3], ...HAT(-2), ms: 360 },
    { view: FRONT, rh: [12, 3], ...HAT(-2), blink: 1, ms: 140 },
    { view: FRONT, rh: [12, 5], in: 1, vfx: [puff(-4)], ms: 200 },
    { view: FRONT, ms: 420 },
  ]).frames;

  const card = (x, y, n) => [...pix(x, y, ["ppppp", "pkpkp", "ppppp", "pkkpp"], { p: PAPER, k: PAPERD }), ...(n ? [["dots", RED, x + 3, y + 1]] : [])];
  const flask = (x, y) => pix(x, y, ["ss", "sS", "ss"], { s: STEEL, S: WHITE });
  const stick = (x, y, n) => [...pix(x, y, ["w".repeat(6 - n)], { w: WOODC }), ["dots", "#e8d2a0", x + 6 - n, y]];
  // A long wooden alphorn from his beak to the ground, its bell turned up.
  const horn = [["dots", HORN, ...lineOf(22, 11, 30, 30).flat()], ["dots", WOODC, ...lineOf(23, 11, 31, 30).flat()], ...pix(29, 30, ["hhhh", "hHHh", ".hh."], { h: HORN, H: WOODC }), ["dots", WOODC, 23, 12, 25, 16, 27, 20, 29, 25]];
  const eagle = (x, y, k) => pix(x, y, k ? ["bb...bb", ".bbkbb.", "...b..."] : ["b.....b", "bbbkbbb", "...b..."], { b: "#5a3418", k: "#f0b440" });
  const cloud = (x, y) => pix(x, y, [".ccc..", "cCCCcc", "cccccc"], { c: SMOKE2, C: SMOKE });
  const beam = (x) => [["trail", 33, 2, x, 30, "#f2d98a"], ["trail", 33, 3, x + 2, 30, "#fff1a8"], ["dots", "#f2d98a", x, 31, x + 1, 31, x + 2, 31]];

  // His helpers, the mountain's own, each its own shape and its own job. One helper is Pfiff, a marmot
  // spotter who stands on his rock with a pair of binoculars and whistles when he sees something. Two
  // adds Steinbock, an ibex who carries the ammunition crate on his back and sets it down. Three adds
  // Dohle, an alpine chough on a post who flies the wind flag, so he can read the wind. The subagent
  // clip is him whistling Pfiff up out of his burrow; crew1-3 are the mountain at work.
  const MAR = { b: "#8a6040", B: "#c8a070", k: INK, g: "#464a58", r: "#86868e", R: "#64646c" };
  const pfiff = (x, f, up = 3) => [...pix(x - 1, 33, ["rrrrrrrr", "RRRRRRRR"].slice(0, 2), MAR),
    ...pix(x, 33 - up * 2, (f % 4 === 3 ? ["..bb..", ".bbbk.", "bbBBb.", ".bBBb.", ".bbbb.", ".b..b."] : ["..bb..", ".bbggg", "bbBBb.", ".bBBb.", ".bbbb.", ".b..b."]).slice(0, up * 2), MAR),
    ...(f % 4 === 3 ? [["dots", WHITE, x + 6, 26, x + 7, 25]] : [])];
  const IBX = { b: "#8a7a64", B: "#b4a48a", k: INK, h: "#5a4a34", c: WOODC, C: "#86603a", Z: "#e0b048" };
  const ibex = (x, f) => pix(x, 23, [
    "h.h.......", ".hh.......", "bkb.......", "bbbbcccc..", ".bbbcCZcb.", "..bbbbbbb.",
    "..bBBBbbb.", f % 2 ? "..b.b.b.b." : "..b..bb.b.", f % 2 ? "..b.b.b.b." : ".b...bb..b", "..k.k.k.k.", "..........", "..........", ".........."], IBX);
  const CHO = { b: "#1e1d24", r: "#c8302a", y: "#f0b440", w: "#7e4e26", f: "#dc4a3a", F: "#faf8f2" };
  const dohle = (x, f) => [...pix(x, 18, ["..bb.", ".bbbr", "bbbb.", ".bbb.", "..y..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w.."], CHO),
    ...pix(x + 3, 23, f % 2 ? ["ffFFff", "..ffFF"] : ["ffFFff.", "ffFFff."], CHO)];
  const crew = (n, f) => [...pfiff(27, f), ...(n > 1 ? ibex(37, f) : []), ...(n > 2 ? dohle(51, f) : [])];
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) =>
    F({ view: BARE, head: f >= 6 ? [1, 0] : undefined, blink: f === 3 ? 1 : 0, vfx: crew(n, f), ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: he strokes his black beard, slowly, his eyes up under the hat.
    think: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [19, 12 + (k % 2)], head: [0, k === 3 ? 0 : -1], blink: k === 3 ? 1 : 0,
      ms: k === 3 ? 160 : 320 })) },
    // Reading: his range card held up, the distances to each mark; he ticks one with each look.
    read: keys(true, [0, 1, 2, 3].map((n) => ({ view: BARE, rh: [22, 17], head: [1, 1], blink: n === 3 ? 1 : 0,
      vfx: card(20, 12, n % 2), ms: n === 3 ? 200 : 500 }))),
    // Asking: he scratches under the hat, the hat lifted a little; the "?" is moss green.
    question: keys(true, [
      { view: BARE, ms: 160 },
      { view: BARE, rh: [9, 5], in: 1, ...HAT(-1), fx: [["ask", 16, -8, MOSS]], ms: 160 },
      { view: BARE, rh: [8, 4], head: [1, 1], ...HAT(-1), fx: [["ask", 16, -8, MOSS2]], ms: 200 },
      { view: BARE, rh: [9, 5], head: [1, 1], ...HAT(-1), fx: [["ask", 16, -8, MOSS2]], ms: 200 },
      { view: BARE, rh: [8, 4], head: [1, 1], blink: 1, ...HAT(-1), fx: [["ask", 16, -8, MOSS]], ms: 160 },
      { view: BARE, in: 1, ms: 260 },
    ]),
    // Listening (your voice): turned to you, one glove cupped behind his ear, and a nod.
    listen: keys(true, [0, 1, 2, 3].map((n) => ({ view: FRONT, rh: [21, 8, 1], head: [n === 2 ? 1 : 0, n === 2 ? 1 : 0], blink: n === 3 ? 1 : 0,
      vfx: n === 1 ? [puff(-4)] : [], ms: n === 2 ? 360 : 400 }))),
    // Speaking: turned to you, a man of few words; his beard moves on each, and his breath clouds.
    speak: keys(true, [
      { view: FRONT, moves: [{ chars: "x", rows: [11, 12], cols: [10, 16], dy: 1 }], vfx: [puff(-4)], fx: [["talk", 16, -7, ICE]], ms: 220 },
      { view: FRONT, fx: [["talk", 16, -7, SNOW]], ms: 200 },
      { view: FRONT, rh: [21, 10, 1], moves: [{ chars: "x", rows: [11, 12], cols: [10, 16], dy: 1 }], vfx: [puff(-3)], fx: [["talk", 16, -7, ICE]], ms: 260 },
      { view: FRONT, blink: 1, ms: 120 }, { view: FRONT, ms: 400 },
    ]),
    // Dancing: a Schuhplattler. He slaps his thighs, then lifts one boot and slaps the heel, in time.
    dance: { loop: true, frames: [
      F({ view: BARE, lh: [8, 23], rh: [18, 23], fx: [["spark", 13, 23, FLASH]], ms: 150 }),
      F({ view: BARE, lh: [6, 18, 1], rh: [21, 18, 1], head: [1, 0], ms: 150 }),
      F({ view: BARE, lh: [8, 23], rh: [18, 23], fx: [["spark", 13, 23, FLASH]], ms: 150 }),
      F({ view: BARE, rh: [17, 29], legs: [TAP], head: [1, 1], fx: [["spark", 18, 31, FLASH], ["note", 22, -6, MOSS2]], ms: 180 }),
    ] },
    // Swallowing (a dropped file): a pull from his hip flask, the head back, a hard blink.
    swallow: keys(false, [
      { view: BARE, rh: [21, 16], vfx: flask(20, 13), ms: 200 },
      { view: BARE, rh: [21, 11], head: [0, -1], in: 1, vfx: flask(21, 8), ms: 320 },
      { view: BARE, rh: [21, 16], in: 1, vfx: flask(20, 13), ms: 120 },
      { view: BARE, band: 1, blink: 1, ms: 200 }, { view: BARE, blink: 1, vfx: [puff(0)], ms: 160 }, { view: BARE, ms: 400 },
    ]),
    // Preening: snow on his shoulders; he brushes it off with the back of one glove, and the brush stands.
    preen: keys(false, [
      { view: BARE, vfx: [["dots", SNOW, 6, 13, 7, 13, 19, 13, 20, 13, 8, 12]], ms: 200 },
      { view: BARE, rh: [9, 13], in: 1, head: [-1, 1], vfx: [["dots", SNOW, 6, 13, 19, 13, 20, 13]], ms: 160 },
      { view: BARE, rh: [6, 15], head: [-1, 1], vfx: [["dots", SNOW, 5, 18, 19, 13, 20, 13]], ms: 160 },
      { view: BARE, rh: [21, 15], head: [1, 1], vfx: [["dots", SNOW, 5, 25, 20, 13]], ms: 200 },
      { view: BARE, rh: [22, 17], head: [1, 1], vfx: [["dots", SNOW, 5, 33, 22, 20]], ms: 160 },
      { view: BARE, vfx: [tuft(0), ["dots", SNOW, 22, 30]], fx: [["star", 6, -2, WHITE]], ms: 400 },
    ]),
    // Startled: his finger slips and the rifle goes off straight up; the hat jumps off his head.
    startle: { loop: false, frames: [
      { dy: -2, ...HAT(-3), vfx: [["dots", FLASH, 24, -2, 25, -3, 24, -4], ["dots", WHITE, 24, -3]], fx: [["bang", 12, -8, FLASH]], ms: 110 },
      { dy: -1, ...HAT(-2), vfx: [smoke(24, -5, 2)], fx: [["bang", 12, -8, FLASH]], ms: 160 },
      { head: [-1, 1], ...HAT(-1), vfx: [smoke(24, -7, 1)], ms: 300 }, { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Basking: turned to the alpine sun, eyes shut, the snow glittering; his breath goes up in clouds.
    sun: { loop: true, frames: [0, 1].map((k) => F({ view: FRONT, head: [0, -1], shut: 1,
      vfx: [...SUNBALL, puff(-4 + k)], fx: k ? [["star", 24, 30, WHITE], ["star", 3, 26, WHITE]] : [["star", 27, 33, WHITE]], ms: 900 })) },
    // Threatening: down on one knee, the rifle on you; the scope catches the light and his eye burns.
    threat: { loop: true, frames: [
      P(AIM, { glow: 1, ms: 360 }),
      P(AIM, { recolor: { C: WHITE, e: RED }, vfx: [["dots", WHITE, 22, 12, 23, 13]], fx: [["vein", 18, -7, RED]], ms: 140 }),
      P(AIM, { dx: 1, recolor: { e: RED }, fx: [["vein", 18, -7, RED]], ms: 100 }),
      P(AIM, { recolor: { e: "#8a2a2a" }, ms: 320 }),
    ] },
    // Gaping (a file held over him): he looks straight up; a golden eagle circles over him.
    gape: keys(true, [0, 1, 2].map((k) => ({ view: BARE, head: [0, -1], ...HAT(-1), blink: k === 2 ? 1 : 0,
      vfx: eagle([8, 15, 22][k], -7 + (k % 2), k % 2), ms: k === 2 ? 160 : 300 }))),
    fly: { loop: true, frames: GK.rise([["dots", SNOW, 9, 33, 18, 34, 12, 31]]) },
    // Editing: he thumbs fresh rounds into the loops of his bandolier, one at a time.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [10 + k, 15 + k], head: [-1, 1],
      vfx: [shell(10 + k, 14 + k, k === 3 ? BRASS2 : BRASS)], blink: k === 3 ? 1 : 0, ms: 260 })) },
    // Planning: he licks a finger and holds it up to the wind; the wind goes by; he marks his range card.
    plan: keys(true, [
      { view: BARE, rh: [21, 10, 1], head: [1, 0], ms: 260 },
      { view: BARE, rh: [22, 2, 1], head: [1, -1], in: 1, vfx: [["trail", 0, -2, 12, -2, ICE]], ms: 300 },
      { view: BARE, rh: [22, 2, 1], head: [1, -1], vfx: [["trail", 12, -3, 30, -3, ICE], tuft(2)], ms: 300 },
      { view: BARE, lh: [16, 17], rh: [20, 17], head: [1, 1], in: 1, vfx: card(15, 13, 0), ms: 300 },
      { view: BARE, lh: [16, 17], rh: [19, 16], head: [1, 1], vfx: card(15, 13, 1), fx: [["spark", 18, 14, WHITE]], ms: 500 },
    ]),
    // A helper sent: two fingers in his beak, a whistle; Pfiff the marmot pokes up out of his burrow,
    // stands on his rock and lifts his binoculars. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [21, 11], head: [1, 0], fx: [["note", 26, 2, WHITE]], ms: 260 }),
      F({ view: BARE, rh: [21, 11], head: [1, 0], fx: [["note", 32, 0, WHITE]], vfx: pfiff(27, 0, 1), ms: 200 }),
      F({ view: BARE, head: [1, 0], vfx: pfiff(27, 0, 2), ms: 160 }),
      F({ view: BARE, head: [1, 0], vfx: pfiff(27, 3, 3), ms: 260 }),
      F({ view: BARE, head: [1, 0], vfx: pfiff(27, 0, 3), ms: 300 }),
      F({ view: BARE, blink: 1, vfx: pfiff(27, 1, 3), ms: 400 }),
    ] },
    // The web: the alphorn. One long call goes out over the valleys, and its echo comes back to him,
    // smaller each time.
    web: { loop: true, frames: [
      F({ view: BARE, rh: [23, 16], head: [1, 1], vfx: horn, ms: 300 }),
      F({ view: BARE, rh: [23, 16], head: [1, 1], band: -1, vfx: horn, fx: [["note", 26, 18, GOLD]], ms: 260 }),
      F({ view: BARE, rh: [23, 16], head: [1, 1], band: -1, vfx: horn, fx: [["note", 29, 12, GOLD], ["note", 31, 4, BRASS2]], ms: 260 }),
      F({ view: BARE, rh: [23, 16], head: [1, 1], vfx: horn, fx: [["note", 31, -4, BRASS2]], ms: 300 }),
      F({ view: BARE, rh: [23, 16], head: [1, 0], vfx: [...horn, ["dots", BRASS2, 29, -2, 30, -3]], ms: 300 }),
      F({ view: BARE, rh: [23, 16], head: [1, 0], vfx: [...horn, ["dots", BRASS2, 25, 2]], fx: [["star", 23, 3, WHITE]], ms: 360 }),
    ] },

    // Context nearly full: the climb got heavy. Turned to you, he wipes his brow with a red kerchief; a
    // drop of sweat, and he sags.
    heavy: keys(true, [
      { view: FRONT, head: [0, 1], band: 1, vfx: [puff(-4)], ms: 500 },
      { view: FRONT, rh: [11, 7], head: [0, 1], band: 1, in: 1, vfx: [["dots", RED, 10, 6, 11, 6, 12, 6]], ms: 200 },
      { view: FRONT, rh: [16, 7], head: [0, 1], band: 1, vfx: [["dots", RED, 15, 6, 16, 6, 17, 6]], ms: 200 },
      { view: FRONT, head: [0, 1], band: 1, in: 1, fx: [["drop", 18, 3]], ms: 400 },
      { view: FRONT, ...BRUSHD, head: [0, 2], band: 2, blink: 1, ms: 900 },
    ]),
    // A tool failed and the work goes on: the trigger clicks on nothing. He works the bolt (the dud
    // spins out), feeds a round, and closes it.
    stumble: { loop: false, frames: [
      P(AIM, { ms: 160 }),
      P(AIM, { fx: [["dot", 31, 11]], ms: 240 }),
      P(AIM, { head: [0, 1], vfx: [["dots", BRASS, 16, 13, 15, 12]], ms: 140 }),
      P(AIM, { head: [0, 1], vfx: [["dots", BRASS, 15, 12, 14, 12], shell(17, 9, BRASS2)], ms: 120 }),
      P(AIM, { head: [0, 1], vfx: [["dots", BRASS, 15, 12, 14, 12], shell(19, 12), ["dots", BRASS, 16, 14]], ms: 160 }),
      P(AIM, { vfx: [["dots", BRASS, 16, 13], ["dots", BRASS, 21, 34, 22, 34]], fx: [["spark", 16, 13, WHITE]], ms: 140 }),
      P(AIM, { vfx: [["dots", BRASS, 21, 34, 22, 34]], ms: 600 }),
    ] },
    // Before he sleeps: a stretch, arms up, then the arms fold and the hat comes down over his eyes.
    yawn: keys(false, [
      { view: BARE, ms: 200 },
      { view: BARE, lh: [3, 4], rh: [24, 4], head: [0, -1], in: 1, moves: [{ chars: "bB", rows: [9, 11], cols: [19, 23], dy: 1 }], ms: 560 },
      { view: BARE, lh: [3, 4], rh: [24, 4], head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [9, 11], cols: [19, 23], dy: 1 }], vfx: [puff(1)], ms: 360 },
      { view: BARE, ...FOLD, in: 1, ms: 300 },
      { view: BARE, ...FOLD, ...HAT(2), shut: 1, head: [0, 1], ms: 900 },
    ]),
    // The user stopped him: turned to you, both palms up, and the brush settles.
    stopped: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [6, 15, 1], rh: [22, 15, 1], in: 1, ms: 400 },
      { view: FRONT, lh: [6, 15, 1], rh: [22, 15, 1], blink: 1, ms: 120 },
      { view: FRONT, lh: [6, 15, 1], rh: [22, 15, 1], ...BRUSHD, vfx: [puff(-4)], ms: 600 },
    ]),
    // Out of turns until the plan resets: he whittles a stick with his knife, the shavings falling, a
    // boot tapping.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((n, k) => F({ view: BARE, lh: [12, 19], rh: [17 + (k % 2), 18], head: [1, 2],
      legs: k % 2 ? [TAP] : [], vfx: [...stick(13, 18, k % 3), ["dots", STEEL, 18 + (k % 2), 17], ["dots", "#e8d2a0", 15 + k, 22 + k * 2, 18, 34, 20, 35]],
      blink: k === 5 ? 1 : 0, ms: 360 })) },
    // The checks passed: he throws his hat in the air, both arms up, and yodels; it comes down on his head.
    celebrate: keys(false, [
      { view: BARE, ms: 160 },
      { view: BARE, rh: [14, 3], in: 1, ms: 160 },
      { view: BARE, lh: [4, 3, 1], rh: [24, 2, 1], ...HATOFF, vfx: pix(8, -8, [".U.U.....", ".uuu.hhh.", "..hhhhhhh", "..rrrrrrr", "hhhhhhhhh"], { U: SNOW, u: "#7e4e26", h: MOSS, r: RED }), fx: [["note", 24, -6, GOLD]], ms: 300 },
      { view: BARE, lh: [4, 3, 1], rh: [24, 2, 1], ...HATOFF, head: [0, -1], vfx: pix(9, -6, [".U.U.....", ".uuu.hhh.", "..hhhhhhh", "..rrrrrrr", "hhhhhhhhh"], { U: SNOW, u: "#7e4e26", h: MOSS, r: RED }), fx: [["note", 27, -4, BRASS2], ["note", 22, -7, GOLD]], ms: 300 },
      { view: BARE, lh: [4, 4, 1], rh: [24, 4, 1], fx: [["star", 6, -3, WHITE]], ms: 300 },
      { view: BARE, in: 1, vfx: [puff(0)], ms: 400 },
    ]),
    // The checks failed: the gamekeeper's lantern sweeps the slope. He drops low behind the rock, the
    // brush droops, and his eyes follow the light.
    cops: { loop: true, frames: [
      P(BARE, { vfx: beam(30), ms: 300 }),
      P(BARE, BRUSHD, { sink: { above: 26, by: 3 }, head: [1, 0], vfx: beam(24), fx: [["bang", 12, -8, RED]], ms: 300 }),
      P(BARE, BRUSHD, { sink: { above: 26, by: 3 }, head: [0, 0], vfx: beam(16), ms: 300 }),
      P(BARE, BRUSHD, { sink: { above: 26, by: 3 }, head: [-1, 0], vfx: beam(6), ms: 300 }),
      P(BARE, BRUSHD, { sink: { above: 26, by: 3 }, blink: 1, ms: 300 }),
    ] },
    // An answer about to run out of time: a storm coming over the ridge. Turned to you, the clouds roll in,
    // the snow comes, a boot taps, and the "!" burns.
    hurry: keys(true, [0, 1, 2, 3].map((k) => ({ view: FRONT, legs: k % 2 ? [TAP] : [],
      vfx: [...cloud(20 - k, -8), ...cloud(26 - k, -6), flakes(k, 8), bang(14, -8, k % 2 ? FLASH : BRASS)], ms: 280 }))),
    // The mountain at work beside him: Pfiff, then Steinbock, then Dohle.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = GK.bird("gypaetus");
  HEADS[NAME] = { rows: [
    ".UuUhhh..", "..hhhhhh.", ".hhhhhhhh", "..cckeibb", "..ccccxbB", "...RRxx..",
  ], pal: { U: "#faf8f2", u: "#7e4e26", h: "#425440", c: "#efe6c8", k: INK, e: "#e0402e", i: "#f2e6a0", b: "#86868e", B: "#2a2522", x: "#2e2628", R: "#b82e2a" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}

