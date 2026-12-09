// Era IV. The Dustwind Gunslinger's own clips: a drifter of the open range, in the wind and the dust.
// Who he is, in every clip: slow as noon and fast as lightning (he slouches, drawls and holds a pose
// long; only the gun hand moves in a blink); the straw in his beak is his voice (it wags when he
// thinks, bobs on every word, stands up when he is pleased, droops when he tires and falls when he
// loses); the brim is his face (pushed back to be open, pulled low to sleep, hide or threaten); the
// wind is always somewhere near him; the revolver comes out only for a fight, a scare, his stance and
// the road: action, startle, stumble, edit (a notch is a fight remembered), idle, run, fly, done (he
// spins it home). Every other clip has it in the holster ("bare"), and the clips that speak to you
// turn him three-quarters to you ("front", guns.js).
{
  const NAME = "Dustwind Gunslinger";
  const { BRASS, FLASH, WHITE, SMOKE, SMOKE2, RED, INK, P, flash, shot, shell, smoke, bang } = GK;
  const DUST = "#c8a46a", DUSTD = "#8a6a3e", STRAW = "#e8d27a", SUN = "#ffe08a", POSTER = "#e2cc96";
  const ROPE = "#d0b47a", ROPED = "#8a7040", STEEL = "#8a92a4", STEELD = "#464a58";

  const HAT = (dy, dx = 0) => ({ moves: [{ chars: "hH", rows: [0, 4], cols: [4, 24], dx, dy }] });
  const NOHAT = { drop: { chars: "hH", rows: [0, 4], cols: [4, 24] } };
  // The straw (S in the sprite, at the beak's tip): held up when pleased, drooping when tired. The
  // three-quarter face has it 1 px further in.
  const STRAWS = { up: [0, -1, -2], droop: [0, 1, 2], level: [0, 0, -1], none: null };
  const straw = (k, front, head = [0, 0]) => {
    const x = (front ? 22 : 23) + head[0], y = 8 + head[1];
    if (k === "gone") return { hide: "S" };
    const d = STRAWS[k];
    return { hide: "S", vfx: [["dots", STRAW, x, y + d[0], x + 1, y + d[1], x + 2, y + d[2]]] };
  };
  const dust = (...xy) => ["dots", DUST, ...xy];
  const wind = (y, x0 = 0) => ["dots", "#8a8a96", x0, y, x0 + 1, y, x0 + 2, y, x0 + 6, y + 1, x0 + 7, y + 1];

  // His arms come out from under the poncho in a denim sleeve, a leather glove at the end; `up` shows
  // the palm. They rest out of sight under the poncho, at its edges.
  const arm = (sx, sy) => (x, y, up) => ({ draw: [["sleeve", sx, sy, x, y, "denim", null, 1], ["glove", x, y, "walnut", up]] });
  // The far arm reaching across him shows only from the front of his chest: from the far shoulder it
  // read as a bar laid over the poncho.
  const LH = (x, y, up) => arm(x > 14 ? 13 : 6, 15)(x, y, up), RH = arm(19, 15);
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const RESTL = [6, 20], RESTR = [19, 20];
  const TAP = { rows: [31, 35], cols: [13, 19], dy: -2 };

  // A key pose: { view, lh, rh: [x, y, up], hat, st (straw), ...any frame field }; `go` makes the eased
  // in-betweens from one pose to the next (hands, head, hat and band slide; a prop on both keys stays).
  const F = ({ view, lh, rh, hat, st, hide, ...rest }) => {
    const s = st ? straw(st, view === FRONT, rest.head) : {};
    const h = [hide, s.hide].filter(Boolean).join("");
    return P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, hat ? HAT(hat) : {}, s.vfx ? { vfx: s.vfx } : {}, rest, h ? { hide: h } : {});
  };
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    if (typeof p === "number" || typeof q === "number") return Math.round((p ?? 0) + ((q ?? 0) - (p ?? 0)) * t);
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const ease = (t) => t * t * (3 - 2 * t);
  const go = (a, b, n, ms = 80) => Array.from({ length: n }, (_, i) => {
    const t = ease((i + 1) / (n + 1));
    return F({ view: a.view, lh: mix(a.lh, b.lh, t, RESTL), rh: mix(a.rh, b.rh, t, RESTR), head: mix(a.head, b.head, t, [0, 0]),
      hat: mix(a.hat, b.hat, t, 0) || undefined, band: mix(a.band, b.band, t, 0) || undefined, lean: a.lean, legs: a.legs,
      st: t < 0.5 ? a.st : b.st, vfx: a.vfx && b.vfx ? a.vfx : undefined, ms });
  });
  // A clip from key poses: each key's `in` is how many in-betweens lead to it (from the one before;
  // the first key's from the last, when it loops).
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

  // Attack: the quick draw. He fans the hammer with the flat of his other hand: three shots in a breath,
  // three flashes; then he blows the smoke off the barrel and the straw stands up.
  const fan = (x, y) => LH(x, y);
  ACTIONS[NAME] = [
    F({ gear: [0, -1], head: [1, 0], ms: 200 }),
    P(fan(19, 16), { gear: [-1, -1], vfx: [...flash(28, 18), shot(31, 18, 46), shell(22, 15)], ms: 70 }),
    P(fan(22, 17), { gear: [0, -1], vfx: [shot(36, 18, 58)], ms: 60 }),
    P(fan(19, 16), { gear: [-1, -1], vfx: [...flash(28, 18), shot(31, 18, 48), shell(21, 13)], ms: 70 }),
    P(fan(22, 17), { gear: [0, -1], vfx: [shot(38, 18, 60), ["dots", WHITE, 59, 17, 61, 19]], ms: 60 }),
    P(fan(19, 16), { gear: [-1, -1], vfx: [...flash(28, 18), shot(31, 18, 50), shell(20, 14), ["dots", FLASH, 57, 16, 61, 20]], ms: 70 }),
    { gear: [0, -1], vfx: [smoke(29, 18, 2), shot(40, 18, 62, BRASS)], ms: 120 },
    F({ gear: [0, -3], head: [1, 1], vfx: [["dots", SMOKE, 28, 15, 29, 14], ["dots", BRASS, 20, 35, 22, 35, 24, 35]], ms: 260 }),
    F({ gear: [0, -3], head: [1, 1], st: "up", vfx: [["dots", SMOKE2, 29, 12, 30, 10], ["dots", BRASS, 20, 35, 22, 35, 24, 35]], ms: 300 }),
    F({ st: "up", ms: 300 }),
  ];

  RUN[NAME] = { back: { rows: [23, 35], cols: [6, 11] }, front: { rows: [23, 35], cols: [12, 18] }, top: 20, dust: [8, 17] };

  // Done: the job is finished. He spins the revolver round his finger, drops it in the holster with a
  // slap of dust, touches two fingers to the brim and the straw stands up.
  const spin = (a) => ({ hide: "mM", vfx: [["arc", 21, 19, 4, a, a + 150, "#b8c0d0", 2], ["dots", BRASS, 21, 19]] });
  DONE[NAME] = [
    { ...spin(-90), ms: 80 }, { ...spin(60), ms: 80 }, { ...spin(210), ms: 80 }, { ...spin(-90), ms: 90 }, { ...spin(60), ms: 110 },
    F({ view: BARE, rh: [20, 20], vfx: [dust(22, 23, 23, 22, 17, 24)], ms: 160 }),
    ...keys(false, [
      { view: BARE, rh: [20, 20], ms: 1 },
      { view: BARE, rh: [21, 12], in: 1, ms: 90 },
      { view: BARE, rh: [21, 5], hat: 1, head: [0, 1], st: "up", ms: 320 },
      { view: BARE, rh: [21, 5], hat: 1, head: [0, 1], st: "up", blink: 1, ms: 140 },
      { view: BARE, st: "up", in: 2, ms: 500 },
    ]).frames.slice(1),
  ];

  // Sleep: gun holstered, the hands under the poncho, the hat tipped down over his face; the straw
  // droops, he breathes slow, and a tumbleweed rolls by behind him.
  const weed = (x, y = 31) => pix(x, y, [".ddd.", "dDdDd", "ddddd", ".ddd."], { d: DUSTD, D: DUST });
  SLEEP[NAME] = [
    F({ view: BARE, hat: 3, blink: 1, st: "droop", vfx: weed(-2), ms: 1100 }),
    F({ view: BARE, hat: 3, band: 1, blink: 1, st: "droop", vfx: weed(8), fx: [["zs", 22, -2, DUST]], ms: 1200 }),
    F({ view: BARE, hat: 3, band: 1, blink: 1, st: "droop", vfx: weed(18), fx: [["zs", 22, -2, DUST], ["z", 25, -7, DUSTD]], ms: 1200 }),
    F({ view: BARE, hat: 3, blink: 1, st: "droop", vfx: weed(28), ms: 900 }),
  ];

  // Approval: "say the word". Turned to you, he flips the poncho back off the holster; his hand hangs
  // over the grip with the fingers twitching, and a "!" of brass waits over his hat for your call.
  APPROVAL[NAME] = keys(true, [
    { view: FRONT, rh: [21, 19], ms: 360, vfx: [bang(14, -7, BRASS)] },
    { view: FRONT, rh: [21, 18, 1], vfx: [bang(14, -7, FLASH)], fx: [["star", 18, -6, WHITE]], ms: 90 },
    { view: FRONT, rh: [21, 19], vfx: [bang(14, -7, FLASH)], ms: 300 },
    { view: FRONT, rh: [21, 19], blink: 1, vfx: [bang(14, -7, BRASS)], ms: 120 },
    { view: FRONT, rh: [22, 18, 1], vfx: [bang(14, -7, BRASS)], ms: 90 },
  ]).frames;

  // Search: he raises a hand flat over the brim against the glare, leans in and scans the horizon
  // through the heat; far off something glints and he spots it.
  SEARCH[NAME] = keys(false, [
    { view: BARE, ms: 160 },
    { view: BARE, rh: [19, 4], in: 2, vfx: [wind(30, 24)], ms: 300 },
    { view: BARE, rh: [19, 4], lean: 1, head: [1, 0], vfx: [wind(28, 26)], ms: 340 },
    { view: BARE, rh: [20, 4], lean: 1, head: [2, 0], ms: 340 },
    { view: BARE, rh: [20, 4], lean: 1, head: [2, 0], blink: 1, ms: 120 },
    { view: BARE, rh: [20, 4], lean: 1, head: [2, -1], st: "up", vfx: [dust(32, 12, 33, 11)], fx: [["bang", 12, -7, FLASH], ["star", 31, 9, WHITE]], ms: 420 },
    { view: BARE, st: "up", in: 2, ms: 300 },
  ]).frames;

  // Fail: a gust takes his hat clean off and rolls it away down the street. He grabs at it too late,
  // the straw falls out of his beak, and he stands there bare-headed watching it go.
  const lostHat = (x, y) => pix(x, y, [".hh.", "hhhh"], { h: "#7e5636" });
  FAIL[NAME] = [
    F({ view: BARE, ...HAT(-2, -1), vfx: [wind(2, 24), wind(6, 22)], ms: 120 }),
    F({ view: BARE, ...HAT(-4, -6), lh: [10, 5], vfx: [wind(3, 18)], ms: 110 }),
    F({ view: BARE, ...NOHAT, lh: [9, 2], head: [-1, 0], st: "gone", vfx: [...lostHat(-1, 10), ["dots", STRAW, 23, 10, 24, 11]], ms: 120 }),
    F({ view: BARE, ...NOHAT, lh: [8, 6], head: [-1, 1], st: "gone", vfx: [...lostHat(-3, 28), ["dots", STRAW, 23, 17, 24, 18]], ms: 140 }),
    F({ view: BARE, ...NOHAT, head: [-1, 1], band: 1, st: "gone", vfx: [dust(1, 34, 3, 33), ["dots", STRAW, 22, 35, 23, 35, 24, 34]], ms: 800 }),
    F({ view: BARE, ...NOHAT, head: [-1, 2], band: 1, blink: 1, st: "gone", vfx: [["dots", STRAW, 22, 35, 23, 35, 24, 34]], ms: 700 }),
  ];

  // Hello: turned to you, he touches two fingers to the brim, tips it an inch and nods; the straw
  // stands up.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 160 },
    { view: FRONT, rh: [22, 12], in: 1, ms: 80 },
    { view: FRONT, rh: [21, 5], in: 1, ms: 100 },
    { view: FRONT, rh: [21, 6], hat: 1, head: [0, 1], st: "up", ms: 380 },
    { view: FRONT, rh: [21, 6], hat: 1, head: [0, 1], st: "up", blink: 1, ms: 140 },
    { view: FRONT, rh: [21, 5], st: "up", ms: 160 },
    { view: FRONT, rh: [22, 12], in: 1, ms: 90 },
    { view: FRONT, in: 1, st: "up", ms: 420 },
  ]).frames;

  // The wanted poster: the face on it is his own (the hat, the grey head, the beak), and a price.
  const poster = (x, y, k) => pix(x, y, ["pppppppp", "phhhhhhp", "pphhhhpp", "ppkkkbpp", "ppkkkbbp", "pppppppp", k ? "prrrrrrp" : "prrrprrp", "pppppppp"],
    { p: POSTER, h: "#5a3418", k: "#64646c", b: "#cdb58e", r: RED });
  const canteen = (x, y) => pix(x, y, [".c.", "ggg", "gGg", "ggg"], { c: "#3a2010", g: "#6a7a5a", G: "#9aac86" });
  const blanket = (x, y) => pix(x, y, ["rrrrrr", "pppppp", "rrrrrr"], { r: RED, p: POSTER });
  const harmonica = (x, y) => pix(x, y, ["gGgGg", "kkkkk"], { g: STEEL, G: "#d8dce4", k: STEELD });
  const handHat = (x, y) => pix(x, y, ["..hh..", ".hhhh.", "hhhhhh"], { h: "#7e5636" });
  const knife = (x, y) => ["dots", "#d8dce4", x, y, x + 1, y - 1];
  // A rope loop spun overhead, its far side moving round with the frame.
  const lasso = (k, hx, hy) => {
    const cx = [21, 19, 17, 19][k], rx = [6, 5, 6, 5][k];
    return [["ring", cx, -4, rx, 2, ROPE, false], ["dots", ROPED, cx + [rx, 0, -rx, 0][k], -4], ["trail", hx, hy - 1, cx + 2, -2, ROPE]];
  };
  // A stick scratching a plan in the dust: the trail grows and ends on a red X.
  const plan = (n) => [
    ...(n > 0 ? [["dots", DUSTD, 19, 35, 20, 35, 21, 34]] : []), ...(n > 1 ? [["dots", DUSTD, 22, 34, 23, 34, 24, 35]] : []),
    ...(n > 2 ? [["dots", DUSTD, 25, 35, 26, 34]] : []), ...(n > 3 ? [["dots", RED, 27, 33, 29, 33, 28, 34, 27, 35, 29, 35]] : []),
  ];
  const stick = (hx, hy, tx, ty) => ["trail", hx, hy, tx, ty, "#7e4e26"];
  const sun = (x, y, c = SUN) => [...pix(x, y, [".s.", "sss", ".s."], { s: c }), ["ring", x + 1, y + 1, 3, 3, "#d8a838", true]];
  const star = (x, y, on) => pix(x, y, [".y.", "yyy", ".y."], { y: on ? FLASH : "#a87a24" });

  // His helpers are not men: he rides alone. They are the animals of the range that come when he
  // whistles, each its own shape and its own job, and they face him while they work. One helper is Pardo,
  // his horse (big and slow: he grazes, swishes his tail, paws the ground); two adds Flaca, a coyote
  // (low and quick: she digs for what was lost and sits up to listen); three adds Zip, a roadrunner (tiny
  // and fast: he is gone off the edge and back with something in his beak). The subagent clip is Pardo
  // arriving; crew1-3 are the ones that came, at work. The gun stays holstered while they do it.
  const flip = (rows) => rows.map((r) => [...r].reverse().join(""));
  const HORSE = { h: "#b07a44", H: "#7e4e26", m: "#3a2010", t: "#3a2010", k: "#24242c", r: RED, R: POSTER, g: "#7a8a4a" };
  const HEAD_UP = ["...............mm...", "..............mhhh..", "..............mhkhh.", ".............mhhhhhh", ".............mhhh.HH",
    "............mhhhh...", "...........mhhhh....", "...tt.....mhhhh.....", "..ttt.rrrrrrhhh.....", ".tt.hRrRrRrRhhh.....", ".t.hhhhhhhhhhhhh....",
    "t..hhhhhhhhhhhhh....", "...Hhhhhhhhhhhhh....", "....HHhhhhhhhhH....."];
  const GRAZE = ["....................", "....................", "....................", "....................", "....................",
    "....................", "....................", "...tt...............", "..ttt.rrrrrrhh......", ".tt.hRrRrRrRhhhh....", ".t.hhhhhhhhhhhhhh...",
    "t..hhhhhhhhhhhhhmh..", "...Hhhhhhhhhhhhh.mhh", "....HHhhhhhhhhH..mhh"];
  const LEGS = {
    up: ["....Hh.H....hH.H....", "....H..H....H..H....", "....H..H....H..H....", "....k..k....k..k...."],
    graze: ["....Hh.H....hH.H.hkh", "....H..H....H..H.hhH", "....H..H....H..H..HH", "....k..k....k..k.ggg"],
    paw: ["....Hh.H....hH.H....", "....H..H....H...H...", "....H..H....H....H..", "....k..k....k......."],
    run0: ["...HH.........HH....", "..H..H.......H..H...", ".H....H.....H....H..", ".k.....k...k......k."],
    run1: ["....HhH....HhH......", ".....HH.....HH......", "....H..H...H..H.....", "...k....k.k....k...."],
  };
  // Pardo, his horse, facing him (to the left), his left edge at x; the saddle blanket is at x + 8..13.
  const pardo = (x, pose, swish) => {
    let rows = [...(pose === "graze" ? GRAZE : HEAD_UP), ...LEGS[pose]];
    if (swish) rows = rows.map((r, i) => (i >= 7 && i <= 11 ? ["..tt", ".tt.", "tt..", "t...", "t..."][i - 7] .padEnd(3).slice(0, 3) + r.slice(3) : r));
    return pix(x, 18, flip(rows), HORSE);
  };
  // Flaca, the coyote, facing left: sitting up, ears high, or nose down digging with the dirt flying.
  const COY = { c: "#a08a6a", C: "#7a6648", w: "#e6d4b0", k: INK, N: "#24242c", T: "#4a3a2a", d: DUSTD };
  const flaca = (x, dig, k) => dig
    ? [...pix(x, 27, flip(["TT.........", ".TCccc.....", "..ccccccc..", "..cccccccc.", "..C.C.cckcc", "..C.C...ccN", "..C.C..c.c."]), COY),
      ["dots", DUSTD, x + 11 + k, 29 - k, x + 13 + k * 2, 27 - k, x + 12, 33]]
    : pix(x, 25, flip([".......c.c.", ".......ccc.", "......cckccN", "......cccc..", ".....wcc....", "....wwcc....", "...ccccc....", "..cccccc....", ".Ccccccc....", "TCcc.cc.....", "TT.CC.CC...."]), COY);
  // Zip, the roadrunner, rides on Pardo's saddle (his feet at row 25): standing with his crest up,
  // crouched to dash, gone off the edge (only his dust), or back with a find in his beak.
  const RR = { k: "#24242c", b: "#6a5238", B: "#b08a5a", w: "#efe6c8", e: "#dc4a3a", y: "#3a3a46", f: FLASH, l: "#7a9a4a" };
  const ZIP = ["......kk..", ".....kBbk.", ".....bbeyy", "kk...bbb..", ".kk.bBbb..", "..kbbwbb..", "...bbbb...", "....b.b...", "...bb.bb.."];
  const zip = (x, f) => f === 0 ? pix(x, 16, ZIP, RR)
    : f === 1 ? pix(x + 1, 18, ["......kk...", "kk...kBbk..", ".kkbbbbbeyy", "..kbBwbbb..", "...bbbbb...", "...bb.bb..."], RR)
    : f === 2 ? [["dots", "#8a8a96", 54, 22, 55, 22, 56, 22, 58, 24, 59, 24, 61, 23, 62, 23], dust(x + 4, 24, x + 6, 23)]
    : pix(x, 16, ZIP.map((r, i) => (i === 2 ? r + "ll" : i === 3 ? r.slice(0, 10) + "l" : r)), RR);
  // n helpers on the beat f (0-7): Pardo slow (a pose every 4 beats), Flaca every 2, Zip on his own dash.
  const posse = (n, f) => [
    ...pardo(30, ["graze", "graze", "up", "paw"][Math.floor(f / 2)], f === 4 || f === 5),
    ...(n > 1 ? flaca(51, (f >> 1) % 2 === 0, f % 2) : []),
    ...(n > 2 ? zip(38, [0, 0, 0, 1, 2, 2, 3, 3][f]) : []),
  ];
  const posseClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) =>
    F({ view: BARE, st: f === 7 ? "up" : undefined, blink: f === 5 ? 1 : 0, head: f >= 6 ? [1, 0] : undefined, vfx: posse(n, f), ms: 260 })) });

  UNIQUE[NAME] = {
    // Thinking: arms folded over the poncho, eyes up at the sky, he chews the straw and it wags.
    think: keys(true, [
      { view: BARE, lh: [16, 17], rh: [10, 17], head: [0, -1], ms: 420 },
      { view: BARE, lh: [16, 17], rh: [10, 17], head: [0, -1], st: "up", ms: 220 },
      { view: BARE, lh: [16, 17], rh: [10, 17], head: [0, -1], ms: 220 },
      { view: BARE, lh: [16, 17], rh: [10, 17], head: [0, -1], st: "droop", ms: 220 },
      { view: BARE, lh: [16, 17], rh: [10, 17], head: [1, -1], blink: 1, ms: 140 },
      { view: BARE, lh: [16, 17], rh: [10, 17], head: [1, -1], ms: 600 },
    ]),
    // Reading: a wanted poster held up in both hands, and the face on it is his own; he lowers it, looks
    // out from under the brim, and raises it again.
    read: keys(true, [
      { view: BARE, rh: [23, 17], head: [0, 1], vfx: poster(18, 10, 0), ms: 700 },
      { view: BARE, rh: [23, 17], head: [0, 1], vfx: poster(18, 10, 1), ms: 500 },
      { view: BARE, rh: [23, 20], head: [1, 0], in: 1, st: "up", vfx: poster(18, 13, 1), ms: 520 },
      { view: BARE, rh: [23, 20], head: [1, 0], blink: 1, st: "up", vfx: poster(18, 13, 1), ms: 140 },
      { view: BARE, rh: [23, 17], head: [0, 1], in: 1, vfx: poster(18, 10, 0), ms: 300 },
    ]),
    // Asking: he pushes the hat back with one finger and scratches under it, slow.
    question: keys(true, [
      { view: BARE, ms: 240 },
      { view: BARE, lh: [8, 4], hat: -1, in: 2, fx: [["ask", 17, -7, DUST]], ms: 220 },
      { view: BARE, lh: [8, 2], hat: -1, fx: [["ask", 17, -7, BRASS]], ms: 200 },
      { view: BARE, lh: [9, 3], hat: -1, fx: [["ask", 17, -7, BRASS]], ms: 200 },
      { view: BARE, lh: [8, 2], hat: -1, blink: 1, fx: [["ask", 17, -7, DUST]], ms: 140 },
      { view: BARE, lh: [9, 3], hat: -1, st: "droop", fx: [["ask", 17, -7, BRASS]], ms: 420 },
      { view: BARE, in: 2, ms: 200 },
    ]),
    // Listening (your voice): turned to you, he thumbs the brim up to hear better, then stands still as a
    // post; the straw stops, and he nods once, slow.
    listen: keys(true, [
      { view: FRONT, rh: [20, 4], hat: -1, ms: 300 },
      { view: FRONT, hat: -1, in: 2, ms: 700 },
      { view: FRONT, hat: -1, head: [0, 1], in: 1, inMs: 140, ms: 400 },
      { view: FRONT, hat: -1, in: 1, inMs: 140, ms: 600 },
      { view: FRONT, hat: -1, blink: 1, ms: 140 },
      { view: FRONT, hat: -1, ms: 400 },
    ]),
    // Speaking: a slow drawl, turned to you; the straw bobs on every word and an open hand turns lazily.
    speak: keys(true, [
      { view: FRONT, lh: [5, 18, 1], st: "up", fx: [["talk", 18, -6, DUST]], ms: 240 },
      { view: FRONT, lh: [4, 16, 1], in: 1, fx: [["talk", 18, -6, DUSTD]], ms: 220 },
      { view: FRONT, lh: [5, 18, 1], st: "up", fx: [["talk", 18, -6, DUST]], ms: 240 },
      { view: FRONT, lh: [5, 18], blink: 1, ms: 140 },
      { view: FRONT, lh: [5, 18], ms: 360 },
    ]),
    // Dancing: thumbs hooked in his belt, a line-dance step, heel and toe; the hat bobs and the spurs throw
    // a spark on every stamp.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => F({
      view: BARE, lh: [8, 21], rh: [18, 21], hat: k % 2 ? 0 : 1, st: k === 1 ? "up" : undefined,
      legs: [{ rows: [23, 35], cols: k % 2 ? [6, 11] : [12, 18], dx: k < 2 ? 1 : -1, dy: -2 }], dx: [0, 1, 0, -1][k],
      fx: [["spark", k % 2 ? 8 : 15, 34, FLASH]], ms: 220,
    })) },
    // Swallowing (a dropped file): a long pull from the canteen with his head back, then the back of his
    // glove across the beak, and a dry cough of dust.
    swallow: keys(false, [
      { view: BARE, rh: [19, 15], vfx: canteen(19, 11), ms: 220 },
      { view: BARE, rh: [21, 10], st: "gone", in: 1, vfx: canteen(21, 6), ms: 140 },
      { view: BARE, rh: [21, 9], head: [0, -2], st: "gone", lean: -1, vfx: canteen(21, 5), ms: 520 },
      { view: BARE, rh: [19, 15], in: 1, vfx: canteen(19, 11), ms: 160 },
      { view: BARE, rh: [23, 9], in: 1, ms: 100 },
      { view: BARE, rh: [17, 10], band: 1, vfx: [dust(25, 7, 27, 6)], ms: 160 },
      { view: BARE, blink: 1, vfx: [dust(28, 4)], in: 1, ms: 160 }, { view: BARE, st: "up", ms: 420 },
    ]),
    // Preening: he slaps the dust out of his poncho in clouds, then sets the brim straight.
    preen: keys(false, [
      { view: BARE, ms: 120 },
      { view: BARE, lh: [9, 16], head: [-1, 1], in: 1, vfx: [smoke(6, 15, 1)], ms: 160 },
      { view: BARE, lh: [13, 20], head: [-1, 1], vfx: [smoke(10, 19, 2), dust(4, 14)], ms: 160 },
      { view: BARE, lh: [9, 18], head: [-1, 1], vfx: [smoke(5, 18, 2), dust(14, 21)], ms: 160 },
      { view: BARE, rh: [21, 4], in: 1, vfx: [dust(3, 22, 7, 24, 15, 23)], ms: 200 },
      { view: BARE, rh: [21, 5], hat: 0, st: "up", ms: 280 },
      { view: BARE, st: "up", in: 1, ms: 400 },
    ]),
    // Startled: the one time his eyes go wide. He jumps, the revolver goes off into the sky, the hat pops
    // up and the straw flies.
    startle: { loop: false, frames: [
      F({ dy: -2, ...HAT(-3), gear: [0, -6], st: "up", vfx: [["dots", FLASH, 27, 12, 27, 11, 28, 10], ["dots", WHITE, 27, 10]], recolor: { e: "#fff1a8" }, fx: [["bang", 14, -8, FLASH]], ms: 110 }),
      F({ dy: -1, ...HAT(-2), gear: [0, -6], vfx: [smoke(28, 9, 1)], recolor: { e: "#fff1a8" }, fx: [["bang", 14, -8, FLASH]], ms: 140 }),
      F({ gear: [0, -2], vfx: [["dots", SMOKE2, 29, 6]], ms: 300 }), F({ blink: 1, ms: 120 }), F({ st: "droop", ms: 400 }),
    ] },
    // Basking: turned to the high sun, the hat pushed back and eyes shut; he wipes his brow once and the
    // heat wavers in the air.
    sun: keys(true, [
      { view: FRONT, hat: -2, head: [0, -1], blink: 1, vfx: [...sun(26, -7), ["dots", "#8a8a96", 2, 12, 4, 11]], ms: 900 },
      { view: FRONT, hat: -2, head: [0, -1], blink: 1, lh: [11, 4], in: 2, vfx: [...sun(26, -7), ["dots", "#8a8a96", 3, 12, 5, 11]], ms: 220 },
      { view: FRONT, hat: -2, head: [0, -1], blink: 1, lh: [15, 4], vfx: [...sun(26, -7), ["dots", "#8a8a96", 4, 12, 6, 11]], fx: [["drop", 18, 2, "#7cc4ff"]], ms: 260 },
      { view: FRONT, hat: -2, head: [0, -1], blink: 1, in: 2, st: "up", vfx: [...sun(26, -7), ["dots", "#8a8a96", 5, 12, 7, 11]], ms: 1100 },
    ]),
    // Threatening: high noon. The gun stays in the holster and his hand hangs over it, the fingers
    // twitching; the brim comes down, a tumbleweed blows past, and he spits the straw.
    threat: { loop: true, frames: [
      F({ view: BARE, rh: [21, 19], hat: 1, vfx: [wind(28, 0), ...weed(-2)], ms: 360 }),
      F({ view: BARE, rh: [21, 18, 1], hat: 1, vfx: [wind(28, 8), ...weed(8)], fx: [["vein", 20, -7, RED]], ms: 120 }),
      F({ view: BARE, rh: [21, 19], hat: 1, blink: 1, vfx: [wind(29, 14), ...weed(18)], ms: 360 }),
      F({ view: BARE, rh: [22, 18, 1], hat: 1, st: "gone", vfx: [...weed(27), ["dots", STRAW, 26, 9, 27, 9, 28, 10]], fx: [["vein", 20, -7, RED]], ms: 140 }),
      F({ view: BARE, rh: [21, 19], hat: 1, st: "gone", vfx: [["dots", STRAW, 29, 14, 30, 15]], ms: 360 }),
    ] },
    // Gaping (a file held over him): he swings a lasso up over his head to catch it, looking up.
    gape: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [24, 4 + (k % 2)], head: [0, -1], st: k === 1 ? "up" : undefined, vfx: lasso(k, 24, 4 + (k % 2)), ms: 160 })) },
    fly: { loop: true, frames: GK.rise([dust(6, 35, 18, 35)]) },
    // Editing: he cuts another notch into the revolver's grip with a knife, the straw in the corner of
    // his beak and his eyes down on the work.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ lh: [20 + (k % 2), 17 + (k % 2)], gear: [0, -1], head: [1, 2],
      vfx: [knife(21 + (k % 2), 18 + (k % 2)), ["dots", DUSTD, ...Array.from({ length: k }, (_, i) => [21 + i, 23]).flat()]],
      st: k === 3 ? "up" : undefined, blink: k === 3 ? 1 : 0, ms: k === 3 ? 320 : 200 })) },
    // Planning: he scratches the plan into the dust with a stick, a line at a time, and the last mark is
    // a red X.
    plan: keys(true, [0, 1, 2, 3, 4, 4].map((n, k) => ({ view: BARE, rh: [22 + Math.min(n, 3), 21], head: [1, 2], in: 1,
      vfx: [stick(22 + Math.min(n, 3), 21, 19 + Math.min(n, 3) * 2 + 1, 34), ...plan(n)], st: n === 4 ? "up" : undefined,
      blink: k === 5 ? 1 : 0, ms: k >= 4 ? 420 : 260 }))),
    // A helper sent: two fingers in his beak, a whistle, and Pardo gallops in from the far side, slows,
    // and stops at his place beside him with a snort; this is where crew1 picks up.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [20, 9], head: [1, 0], st: "gone", ms: 200 }),
      F({ view: BARE, rh: [20, 9], head: [1, 0], st: "gone", fx: [["note", 22, -6, BRASS]], ms: 260 }),
      F({ view: BARE, head: [1, 0], vfx: pardo(58, "run0"), ms: 100 }),
      F({ view: BARE, head: [1, 0], vfx: [...pardo(48, "run1"), dust(66, 34)], ms: 100 }),
      F({ view: BARE, head: [1, 0], vfx: [...pardo(39, "run0"), dust(56, 34, 58, 33)], ms: 110 }),
      F({ view: BARE, head: [1, 0], vfx: [...pardo(32, "run1"), dust(48, 34, 50, 33)], ms: 140 }),
      F({ view: BARE, head: [1, 0], vfx: [...pardo(31, "paw"), dust(44, 34, 46, 33, 42, 35)], ms: 200 }),
      F({ view: BARE, head: [1, 0], vfx: [...pardo(30, "up"), smoke(26, 25, 1)], ms: 300 }),
      F({ view: BARE, st: "up", vfx: pardo(30, "up", true), ms: 500 }),
      F({ view: BARE, st: "up", blink: 1, vfx: pardo(30, "up"), ms: 400 }),
    ] },
    // The web: smoke signals. A small fire at his feet; he lifts a blanket off it and lowers it, and the
    // smoke goes up in puffs.
    web: { loop: true, frames: [
      F({ view: BARE, rh: [23, 25], head: [1, 1], vfx: [["dots", FLASH, 26, 34, 27, 33], ["dots", RED, 27, 34], ...blanket(22, 28)], ms: 260 }),
      F({ view: BARE, rh: [23, 20], head: [1, 0], vfx: [["dots", FLASH, 26, 34, 27, 33], ...blanket(22, 23), smoke(27, 29, 1)], ms: 200 }),
      F({ view: BARE, rh: [23, 25], head: [1, 0], vfx: [["dots", FLASH, 26, 34], ...blanket(22, 28), smoke(27, 22, 2)], ms: 220 }),
      F({ view: BARE, rh: [23, 20], head: [1, -1], vfx: [["dots", FLASH, 27, 33], ...blanket(22, 23), smoke(27, 29, 1), smoke(28, 14, 2)], ms: 200 }),
      F({ view: BARE, rh: [23, 25], head: [1, -1], st: "up", vfx: [["dots", FLASH, 26, 34], ...blanket(22, 28), smoke(27, 22, 2), smoke(29, 6, 2)], fx: [["star", 30, -4, FLASH]], ms: 320 }),
    ] },

    // Context nearly full: the heat got to him. Turned to you, hat off, he fans himself with it; the
    // straw droops and a drop of sweat runs.
    heavy: keys(true, [
      { view: FRONT, ...NOHAT, lh: [6, 12], head: [0, 1], band: 1, st: "droop", vfx: handHat(1, 7), ms: 260 },
      { view: FRONT, ...NOHAT, lh: [7, 9], head: [0, 1], band: 1, st: "droop", vfx: handHat(2, 4), ms: 200 },
      { view: FRONT, ...NOHAT, lh: [6, 12], head: [0, 1], band: 1, st: "droop", vfx: handHat(1, 7), ms: 200 },
      { view: FRONT, ...NOHAT, lh: [7, 9], head: [0, 1], band: 1, st: "droop", vfx: handHat(2, 4), fx: [["drop", 16, 3]], ms: 200 },
      { view: FRONT, ...NOHAT, lh: [6, 13], head: [0, 2], band: 2, st: "droop", vfx: handHat(1, 8), fx: [["drop", 16, 5]], ms: 700 },
      { view: FRONT, ...NOHAT, lh: [6, 13], head: [0, 2], band: 2, blink: 1, st: "droop", vfx: handHat(1, 8), ms: 160 },
    ]),
    // A tool failed and the job goes on: the hammer falls on an empty chamber. Click, click; he swings the
    // cylinder open, shakes the brass out, thumbs fresh rounds in and snaps it shut.
    stumble: { loop: false, frames: [
      F({ gear: [0, -1], ms: 160 }),
      F({ gear: [0, -1], vfx: [["dots", SMOKE2, 29, 18]], fx: [["dot", 31, 14]], ms: 220 }),
      F({ gear: [0, -1], fx: [["dot", 31, 14], ["dot", 33, 13]], head: [1, 1], ms: 260 }),
      F({ gear: [-2, -3], lh: [20, 16], head: [1, 2], vfx: [["dots", STEEL, 22, 14, 22, 15]], ms: 140 }),
      F({ gear: [-2, -3], lh: [20, 16], head: [1, 2], vfx: [["dots", STEEL, 22, 14, 22, 15], shell(23, 20), shell(21, 22)], ms: 110 }),
      F({ gear: [-2, -3], lh: [20, 16], head: [1, 2], vfx: [["dots", STEEL, 22, 14, 22, 15], shell(23, 27), shell(21, 30), ["dots", BRASS, 20, 35]], ms: 110 }),
      F({ gear: [-2, -3], lh: [21, 14], head: [1, 2], vfx: [["dots", STEEL, 22, 14, 22, 15], ["dots", BRASS, 21, 12, 20, 35, 22, 35, 24, 35]], ms: 160 }),
      F({ gear: [-2, -3], lh: [21, 15], head: [1, 2], vfx: [["dots", STEEL, 22, 14, 22, 15], ["dots", BRASS, 21, 13, 20, 35, 22, 35, 24, 35]], ms: 160 }),
      F({ gear: [0, -1], head: [1, 1], vfx: [["dots", BRASS, 20, 35, 22, 35, 24, 35]], fx: [["spark", 22, 17, WHITE]], ms: 120 }),
      F({ gear: [0, -1], st: "up", vfx: [["dots", BRASS, 20, 35, 22, 35, 24, 35]], ms: 600 }),
    ] },
    // Before he sleeps: a long stretch, arms up and beak open, then the hat slides down over his eyes a
    // notch at a time and the straw droops.
    yawn: keys(false, [
      { view: BARE, ms: 200 },
      { view: BARE, lh: [4, 5], rh: [22, 5], lean: -1, head: [0, -1], in: 2, moves: [{ chars: "b", rows: [8, 8], cols: [20, 23], dy: 1 }], ms: 560 },
      { view: BARE, lh: [4, 5], rh: [22, 5], lean: -1, head: [0, -1], blink: 1, moves: [{ chars: "b", rows: [8, 8], cols: [20, 23], dy: 1 }], vfx: [dust(26, 5)], ms: 420 },
      { view: BARE, hat: 1, in: 2, st: "droop", ms: 400 },
      { view: BARE, hat: 2, blink: 1, st: "droop", ms: 480 },
      { view: BARE, hat: 3, blink: 1, band: 1, st: "droop", ms: 800 },
    ]),
    // The user stopped him mid-word. Turned to you, both palms up ("easy, easy"), then he lowers them slow
    // and the straw dips.
    stopped: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [5, 12, 1], rh: [22, 12, 1], in: 2, ms: 160 },
      { view: FRONT, lh: [5, 11, 1], rh: [22, 11, 1], blink: 1, ms: 160 },
      { view: FRONT, lh: [5, 12, 1], rh: [22, 12, 1], ms: 420 },
      { view: FRONT, lh: [5, 17, 1], rh: [22, 17, 1], st: "droop", in: 2, ms: 320 },
      { view: FRONT, st: "droop", in: 2, ms: 500 },
    ]),
    // Out of turns until the plan resets: nothing to do but wait. He plays a few slow notes on a
    // harmonica, eyes shut, and a boot taps the time.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, lh: [19, 10], rh: [23, 11], st: "gone", blink: k === 2 || k === 3 ? 1 : 0,
      head: [0, k % 3 === 2 ? -1 : 0], legs: k % 2 ? [TAP] : [], vfx: harmonica(18, 9),
      fx: k === 1 ? [["note", 24, -4, DUST]] : k === 4 ? [["note", 27, -6, BRASS]] : [], ms: k === 3 ? 520 : 300 })) },
    // The checks passed: he throws his hat up in the air with a whoop, it spins, and he catches it back on
    // his head; the spurs spark.
    celebrate: keys(false, [
      { view: BARE, rh: [20, 4], ms: 160 },
      { view: BARE, rh: [21, 0], hat: -4, dy: -1, st: "up", ms: 90 },
      { view: BARE, hat: -6, st: "up", vfx: [["dots", WHITE, 13, -11]], fx: [["bang", 22, -6, FLASH]], ms: 160 },
      { view: BARE, hat: -8, st: "up", fx: [["bang", 22, -6, FLASH], ["spark", 8, 34, FLASH], ["spark", 15, 34, FLASH]], dy: -2, ms: 200 },
      { view: BARE, hat: -5, st: "up", ms: 120 },
      { view: BARE, hat: -3, st: "up", ms: 90 },
      { view: BARE, hat: 1, st: "up", band: 1, ms: 120 },
      { view: BARE, st: "up", fx: [["star", 13, -2, WHITE]], ms: 300 }, { view: BARE, st: "up", blink: 1, ms: 120 }, { view: BARE, st: "up", ms: 400 },
    ]),
    // The checks failed: the sheriff's star glints at the edge. Turned to you, he pulls the bandana up
    // over his beak, the brim down, his eyes slide side to side and he backs off half a step.
    cops: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: FRONT, hat: 1, st: "gone", rh: k === 0 ? [16, 10] : undefined, dx: k === 1 || k === 2 ? -1 : 0,
      moves: [{ chars: "R", rows: [9, 10], cols: [8, 20], dy: -2 }, { chars: "ke", rows: [6, 6], cols: [9, 18], dx: k < 2 ? -1 : 1 }],
      vfx: star(k < 2 ? 0 : 27, 15, k % 2), lamp: { x: k < 2 ? 1 : 28, y: 16, r: 10, c: "#ffd25a" }, ms: 300 })) },
    // An answer about to run out of time: sundown's coming. Turned to you, he points at the sun sinking
    // at the edge, then at you, twice; a boot taps and the "!" burns.
    hurry: keys(true, [
      { view: FRONT, rh: [25, 5], vfx: [...sun(27, -2, "#ff9a4a"), bang(13, -7, BRASS)], ms: 300 },
      { view: FRONT, rh: [24, 14], in: 1, inMs: 60, legs: [TAP], vfx: [...sun(27, -1, "#ff9a4a"), bang(13, -7, FLASH)], ms: 160 },
      { view: FRONT, rh: [22, 15], vfx: [...sun(27, 0, "#ff7a3a"), bang(13, -7, BRASS)], ms: 120 },
      { view: FRONT, rh: [24, 14], legs: [TAP], vfx: [...sun(27, 1, "#ff7a3a"), bang(13, -7, FLASH)], ms: 160 },
      { view: FRONT, rh: [22, 15], vfx: [...sun(27, 2, "#ff6a3a"), bang(13, -7, BRASS)], ms: 300 },
    ]),
    // His helpers at work beside him: Pardo, then Flaca, then Zip.
    crew1: posseClip(1), crew2: posseClip(2), crew3: posseClip(3),
  };

  BIRDS[NAME] = GK.bird("gyps-rueppelli", { trail: [DUST, DUSTD, BRASS] });
  HEADS[NAME] = { rows: [
    "...hhh...", "hhhhhhhhh", "..FFFFF..", ".ffkekbbb", ".ffffbbbB", "...RHR...",
  ], pal: { h: "#7e4e26", F: "#3a3a2a", f: "#5a5a44", k: INK, e: "#e8a030", b: "#e8d8b0", B: "#8a7a5a", R: "#b82e2a", H: "#b82e2a" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
