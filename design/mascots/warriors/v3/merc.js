// Era IV. The Brass Mercenary's own clips: a bounty hunter in a long trench coat, all business. Who he
// is, in every clip: exact (no wasted move: a gesture snaps to its mark, holds, and stops); everything
// is counted (shells, coins, names, seconds); the shades are his face, since his eyes never show (blue
// at rest, a white glint when he spots value, red when he threatens, fogged when the job is heavy,
// dark when he sleeps; the dark flick is his blink); the turned-up collar is his voice (it flicks on
// each word). Two guns: the lever carbine rests on his shoulder as his stance and comes down only to be
// used (action, fail, startle, stumble, run, fly); the revolver at his left hip is his quick hand (threat,
// dance, idle). Every other clip has the carbine slung on his back ("bare"), and the clips that speak to
// you turn him three-quarters to you ("front", guns.js). He trusts no one and pays no one: his helpers
// are brass clockwork he winds himself.
{
  const NAME = "Brass Mercenary";
  const { BRASS, BRASS2, FLASH, WHITE, SMOKE, SMOKE2, RED, GOLD, INK, P, flash, shell, smoke, coins, bang } = GK;
  const LENS = "#4ab4ff", LENS2 = "#e0f4ff", DIM = "#16283c", PAPER = "#d8ccaa", PAPERD = "#9a8c68", SAND = "#c8a46a", MAPC = "#c8b080";
  const STEEL = "#b8c0d0", FOG = "#9aa4b0";

  // The carbine (and the hand on it) leaves the drawing and is drawn at a hand, turned.
  WEAPONS[NAME] = { name: "lever carbine", chars: "mnHo", cols: [20, 25], pivot: [22.5, 14], angle: -90 };
  const ST = (hx, hy, ang) => ({ drop: { chars: "mnHo", cols: [20, 25] }, draw: held([19, 11], "tanC", hx, hy, ang, "slate") });
  const LEVEL = (dx = 0) => ST(15 + dx, 14, 0);
  // The shades gone dark: his eyes shut behind them.
  const DOWN = { recolor: { l: DIM } };
  const GLINT = { recolor: { l: LENS2 } };
  const bullet = (x, k) => ["trail", x, 14, x + 7, 14, k ? WHITE : FLASH];
  // The revolver in a glove at (x, y), pointing right, or spun (k = 0..3: right, down, left, up); drawn,
  // it leaves the holster empty.
  const REV = { hide: "M" };
  const RV = { s: STEEL, Q: "#6a7486", k: "#2e3440", M: "#7e4e26" };
  const rev = (x, y, k = 0) => pix(...[[x - 1, y - 1, ["kssss", "MQ...", "M...."]], [x - 1, y - 1, ["MM.", ".Qk", ".s.", ".s.", ".s."]],
    [x - 4, y - 1, ["ssssk", "...QM", "....M"]], [x - 1, y - 4, [".s.", ".s.", ".s.", ".Qk", "MM."]]][k], RV);

  // His arms in the coat's sleeves (a step darker than the coat, 3 px), slate gloves; `up` shows
  // the palm. The far arm reaching across him shows only from the front of his chest.
  const arm = (sx, sy) => (x, y, up) => ({ draw: [["sleeve", sx, sy, x, y, "tanC", null, 1], ["glove", x, y, "slate", up]] });
  const LH = (x, y, up) => arm(x > 14 ? 13 : 8, 12)(x, y, up), RH = arm(19, 12);
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const RESTL = [6, 20], RESTR = [21, 19];
  const TAP = { rows: [29, 35], cols: [15, 18], dy: -2 };
  // The collar flicks up on a word.
  const SCARF = (d) => ({ moves: [{ chars: "T", rows: [7, 9], cols: [7, 21], dy: -Math.abs(d) }] });

  // A key pose: { view, lh, rh: [x, y, up], shut: 1 (shades dark), ...any frame field }; `go` makes the
  // in-betweens. His are few and quick: he snaps to a pose and holds it.
  const F = ({ view, lh, rh, shut, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, shut ? DOWN : {}, rest);
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    if (typeof p === "number" || typeof q === "number") return Math.round((p ?? 0) + ((q ?? 0) - (p ?? 0)) * t);
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const go = (a, b, n, ms = 60) => Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / (n + 1);
    return F({ view: a.view, lh: mix(a.lh, b.lh, t, RESTL), rh: mix(a.rh, b.rh, t, RESTR), head: mix(a.head, b.head, t, [0, 0]),
      band: mix(a.band, b.band, t, 0) || undefined, shut: t < 0.5 ? a.shut : b.shut, vfx: a.vfx && b.vfx ? a.vfx : undefined, ms });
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

  // Attack: he swings the carbine down off his shoulder, his other hand under the fore-end, and fires
  // one round; the kick, a hard pull on the lever (one case jumps out), a second round, the lever again,
  // and the barrel up.
  const BRACE = LH(17, 15);
  const LEVER = (k) => ({ vfx: [shell(18, 15 - k * 3, k ? BRASS2 : BRASS)], fx: [["spark", 18, 16, WHITE]] });
  ACTIONS[NAME] = [
    P(ST(21, 12, -90), { head: [1, 0], ms: 140 }),
    P(LEVEL(), BRACE, { head: [1, 0], ms: 180 }),
    P(LEVEL(-2), LH(15, 15), { head: [1, 0], dx: -1, vfx: [...flash(31, 14, true), bullet(36, 0)], ms: 80 }),
    P(LEVEL(), BRACE, { head: [1, 0], vfx: [smoke(32, 14, 1), bullet(48, 1)], ms: 90 }),
    P(LEVEL(), LH(17, 17), LEVER(0), { head: [1, 0], ms: 90 }),
    P(LEVEL(), BRACE, LEVER(1), { head: [1, 0], ms: 120 }),
    P(LEVEL(-2), LH(15, 15), { head: [1, 0], dx: -1, vfx: [...flash(31, 14, true), bullet(36, 0)], ms: 80 }),
    P(LEVEL(), BRACE, { head: [1, 0], vfx: [smoke(32, 14, 2), bullet(48, 1)], ms: 110 }),
    P(LEVEL(), LH(17, 17), LEVER(0), { head: [1, 0], ms: 90 }),
    P(LEVEL(), BRACE, { head: [1, 0], vfx: [shell(16, 8, BRASS2), smoke(33, 13, 1)], ms: 140 }),
    { vfx: [shell(14, 20)], ms: 140 },
    { vfx: [["dots", BRASS, 14, 35, 15, 35]], ms: 400 },
  ];

  // Idle: a pull on the carbine's lever (one case out, caught and pocketed), then his left hand drops
  // to the revolver, spins it once round the finger and drops it home.
  IDLE[NAME] = idleOf([
    { gear: [0, 1], ms: 160 },
    { gear: [0, 2], vfx: [shell(21, 10)], ms: 110 },
    { gear: [0, 2], vfx: [shell(19, 7, BRASS2)], ms: 120 },
    { gear: [0, 1], vfx: [shell(18, 10)], fx: [["spark", 22, 11, WHITE]], ms: 120 },
    { ms: 300 },
    P(LH(6, 19), REV, { vfx: rev(6, 19, 0), ms: 140 }),
    P(LH(5, 18), REV, { vfx: rev(5, 18, 1), ms: 90 }),
    P(LH(5, 18), REV, { vfx: rev(5, 18, 2), ms: 90 }),
    P(LH(5, 18), REV, { vfx: rev(5, 18, 3), ms: 90 }),
    P(LH(5, 18), REV, { vfx: rev(5, 18, 0), ms: 90 }),
    P(LH(5, 18), REV, { vfx: rev(5, 18, 1), ms: 120 }),
    { head: [1, 0], ms: 420 },
  ]);

  RUN[NAME] = { back: { rows: [23, 35], cols: [10, 13] }, front: { rows: [23, 35], cols: [14, 18] }, hem: [23, 28], top: 21, dust: [10, 18] };

  // Done: the bounty is paid. Carbine slung, he weighs the bag of coin in his open glove: two
  // short tosses, the coins chink, one nod, and it goes inside the coat.
  const bag = (x, y) => pix(x, y, [".kk.", "rrrr", "rRrr", ".rr."], { r: "#b88a52", R: "#e0bc84", k: GOLD });
  DONE[NAME] = keys(false, [
    { view: BARE, rh: [24, 16, 1], vfx: bag(22, 12), ms: 200 },
    { view: BARE, rh: [24, 14, 1], vfx: [...bag(22, 7), coins(24, 5)], ms: 110 },
    { view: BARE, rh: [24, 16, 1], vfx: [...bag(22, 12)], fx: [["star", 25, 9, WHITE]], ms: 200 },
    { view: BARE, rh: [24, 14, 1], vfx: [...bag(22, 7), coins(22, 4, 26, 5)], ms: 110 },
    { view: BARE, rh: [24, 16, 1], head: [0, 1], vfx: bag(22, 12), ms: 300 },
    { view: BARE, rh: [16, 15], in: 1, vfx: bag(14, 12), ms: 120 },
    { view: BARE, ms: 500 },
  ]).frames;

  // Sleep: carbine slung, the shades gone dark, arms folded, chin in the collar.
  const FOLD = { lh: [17, 17], rh: [11, 17] };
  SLEEP[NAME] = [
    F({ view: BARE, ...FOLD, shut: 1, head: [0, 1], ms: 1000 }),
    F({ view: BARE, ...FOLD, shut: 1, head: [0, 1], band: 1, fx: [["zs", 21, -3, SAND]], ms: 1300 }),
    F({ view: BARE, ...FOLD, shut: 1, head: [0, 1], band: 1, fx: [["zs", 21, -3, SAND], ["z", 24, -8, BRASS]], ms: 1300 }),
  ];

  // Approval: name your price. Turned to you, he holds up one gold coin between two fingers
  // and waits; the coin glints and the "!" is brass.
  const coin = (x, y, hot) => pix(x, y, [".g.", "gGg", ".g."], { g: GOLD, G: hot ? WHITE : BRASS2 });
  APPROVAL[NAME] = keys(true, [
    { view: FRONT, rh: [22, 10], vfx: [...coin(21, 6, 0), bang(14, -8, BRASS)], ms: 420 },
    { view: FRONT, rh: [22, 10], vfx: [...coin(21, 6, 1), bang(14, -8, FLASH)], fx: [["star", 24, 5, WHITE]], ms: 120 },
    { view: FRONT, rh: [22, 10], vfx: [...coin(21, 6, 0), bang(14, -8, BRASS)], ms: 420 },
    { view: FRONT, rh: [22, 10], blink: 1, vfx: [...coin(21, 6, 0), bang(14, -8, BRASS)], ms: 120 },
  ]).frames;

  // Search: two fingers to the side of his shades; their sight rings zoom out, scanning, and the lens
  // catches what he wants and glints.
  SEARCH[NAME] = keys(false, [
    { view: BARE, head: [1, 0], ms: 200 },
    { view: BARE, rh: [19, 5], head: [1, 0], in: 1, vfx: [["ring", 17, 5, 2, 2, LENS, true]], ms: 260 },
    { view: BARE, rh: [19, 4], head: [2, 0], vfx: [["ring", 18, 5, 3, 3, LENS, true]], ms: 260 },
    { view: BARE, rh: [19, 5], head: [2, -1], vfx: [["ring", 18, 4, 3, 3, LENS, true]], ms: 260 },
    { view: BARE, rh: [19, 5], head: [2, -1], ...GLINT, glow: 1, vfx: [["ring", 18, 4, 3, 3, LENS2, false]], fx: [["bang", 10, -8, BRASS], ["star", 21, 3, WHITE]], ms: 380 },
    { view: BARE, in: 1, ms: 260 },
  ]).frames;

  // Fail: he pulls the trigger and the carbine jams: a puff from the breech, nothing else. He shakes it,
  // looks at it, and his head drops.
  FAIL[NAME] = [
    P(LEVEL(), BRACE, { head: [1, 0], ms: 200 }),
    P(LEVEL(), BRACE, { head: [1, 0], vfx: [["dots", SMOKE2, 18, 13, 19, 12]], fx: [["spark", 18, 13, FLASH]], ms: 120 }),
    P(LEVEL(), BRACE, { head: [1, 1], vfx: [smoke(18, 11, 1)], ms: 200 }),
    P(LEVEL(1), LH(18, 15), { head: [1, 1], dx: 1, ms: 90 }), P(LEVEL(-1), LH(16, 15), { head: [1, 1], dx: -1, ms: 90 }), P(LEVEL(1), LH(18, 15), { head: [1, 1], ms: 90 }),
    P(LEVEL(), { head: [0, 2], band: 1, fx: [["dizzy", 12, -6, SMOKE]], ms: 800 }),
  ];

  // Hello: turned to you, two fingers to the shades and off again, once: a salute that costs nothing.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 140 },
    { view: FRONT, rh: [19, 3], in: 1, ms: 80 },
    { view: FRONT, rh: [19, 3], head: [0, 1], ms: 300 },
    { view: FRONT, rh: [23, 1], ms: 120 },
    { view: FRONT, rh: [23, 1], blink: 1, ms: 120 },
    { view: FRONT, in: 1, ms: 420 },
  ]).frames;

  const list = (x, y, n) => [...pix(x, y, ["pppppp", "pk.kkp", "pppppp", "pkk.kp", "pppppp", "pk.kkp", "pppppp"], { p: PAPER, k: PAPERD }),
    ...[[1, 1, 4], [1, 3, 4], [1, 5, 4]].slice(0, n).map(([x0, yy, x1]) => ["trail", x + x0, y + yy, x + x1, y + yy, RED])];
  const flask = (x, y) => pix(x, y, ["ss", "sS", "ss"], { s: STEEL, S: WHITE });
  const map = (stab) => [...pix(14, 13, ["mmmmmmmmm", "mllmmmlmm", "mmmlmmmmm", "mlmmmllmm", "mmmmmmmmm"], { m: MAPC, l: "#8a7050" }),
    ...(stab ? [["dots", RED, 20, 15]] : [])];
  const pad = (x, y, n) => [...pix(x, y, ["pppp", "pppp", "pppp", "pppp"], { p: PAPER }), ...(n ? [["dots", PAPERD, ...[[1, 1], [2, 1], [1, 2], [2, 2], [1, 3]].slice(0, n).flatMap(([a, b]) => [x + a, y + b])]] : [])];
  const pencil = (x, y) => ["dots", "#e0b048", x, y, x + 1, y - 1];
  const glass = (x, y, n) => [...pix(x, y, ["kkk", ".s.", ".s.", "kkk"], { k: "#7e4e26", s: n > 0 ? SAND : "#3a3a46" }), ...(n > 1 ? [["dots", SAND, x + 1, y + 3]] : [])];
  const stack = (x, n) => Array.from({ length: n }, (_, i) => ["dots", i % 2 ? GOLD : BRASS, x, 34 - i, x + 1, 34 - i]);
  const poster = (x, y, torn) => torn
    ? [...pix(x, y, ["ppp.", "pkp.", "ppp."], { p: PAPER, k: "#5a3418" }), ...pix(x + 4, y + 1, [".pp", "prp", "pp."], { p: PAPER, r: RED })]
    : pix(x, y, ["pppppp", "pkkkkp", "pkppkp", "pppppp", "prrrrp", "pppppp"], { p: PAPER, k: "#5a3418", r: RED });
  const sack = (y) => pix(22, y, ["k...k", "rk.kr", "rr.rr", "rrrrr", "rRrrr", ".rrr."], { r: "#8a3a22", R: "#c05a34", k: GOLD });

  // His helpers, brass clockwork he winds himself, each its own shape and its own job. One helper is
  // Tick, a clockwork bloodhound with a wind-up key on its back: nose down, it tracks the scent back and
  // forth. Two adds Tock, a strongbox on four stubby legs: it opens its lid, takes in the coins that
  // come to it, and counts them. Three adds Pip, a clockwork pigeon that flaps off out of sight and
  // back with a rolled message. The subagent clip is him winding Tick and setting it loose; crew1-3
  // are the ones he wound, at work. The carbine stays slung while they work.
  const CW_ = { b: "#e0b048", B: "#a87a24", d: "#6a4a14", k: INK, s: STEEL, S: WHITE, r: RED };
  // Tick, a hound facing right, 16x9 from y26: head up, or nose to the ground; its key turns.
  const tick = (x, f) => [...pix(x, 26, f % 2 === 0
    ? ["B..s............", ".B.ss...........", "..bbbbbbbbbb....", "..bBbBbBbbbbbb..", "..bbbbbbbbbbbkbb", "..bdbbbbbbdbBbbk", "..b.d....b.d....", "..d.d....d.d....", ".dd.dd..dd.dd..."]
    : ["B...s......bbb..", ".B..ss....bbkbb.", "..bbbbbbbbbBbbbk", "..bBbBbBbbbB....", "..bbbbbbbbbB....", "..bdbbbbbbdb....", "..b.d....b.d....", "..d.d....d.d....", ".dd.dd..dd.dd..."], CW_),
    ["dots", f % 4 < 2 ? WHITE : STEEL, x + 4, 26], ...(f % 2 === 0 ? [["dots", SMOKE2, x + 16, 33]] : [])];
  // Tock, the walking strongbox facing left, 12x11 from y24: lid shut, or up with a coin dropping in.
  const tock = (x, f) => {
    const open = f >= 2 && f <= 4, step = f % 2;
    return [...pix(x, 24, [
      ...(open ? ["..BBBBBBBBBB", ".B........B."] : ["............", "............"]),
      open ? "bkkkkkkkkkkb" : "BBBBBBBBBBBB", "bkbbbbbbbbbb", "bbbbbbbsbbbb", "bbbbbbbbbbbb", "BbbbbbbbbbbB", "bbbbbbbbbbbb",
      step ? ".d..d..d..d." : "d..d..d..d..", step ? ".d..d..d..d." : "d..d..d..d..", step ? "dd.dd.dd.dd." : "dd.dd.dd.dd."], CW_),
      ...(f === 2 ? [coins(x + 5, 18)] : f === 3 ? [coins(x + 5, 22)] : []), ...(f === 5 ? [["dots", WHITE, x + 7, 28]] : [])];
  };
  // Pip, the clockwork pigeon facing left, on its post: sitting, flapping up, gone, back with a note.
  const pip = (x, f) => {
    const post = pix(x + 2, 26, ["dd", "dd", "dd", "dd", "dd", "dd", "dd", "dd", "dd"], CW_);
    const sit = pix(x, 20, ["..bb...", ".kbbb..", "rbbbBB.", ".bbbBBB", "..bbbB.", "...s..."], CW_);
    const up = pix(x, 13, ["B.....B", "BB...BB", ".bbbbb.", "rbkbb..", "..bb..."], CW_);
    return [...post, ...(f === 4 || f === 5 ? [["dots", BRASS, x + 3, 1, x + 5, 0]] : f === 3 ? up : f === 6 ? [...sit, ["dots", PAPER, x - 1, 22, x - 2, 22]] : sit)];
  };
  const crew = (n, f) => [...tick(26 + (f % 2), f), ...(n > 1 ? tock(43, f) : []), ...(n > 2 ? pip(55, f) : [])];
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) =>
    F({ view: BARE, head: f >= 6 ? [1, 0] : undefined, blink: f === 3 ? 1 : 0, vfx: crew(n, f), ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: he rolls a spare shell across the knuckles of one glove, over and back,
    // eyes on nothing.
    think: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [22, 15], head: [0, k === 3 ? 0 : -1], blink: k === 3 ? 1 : 0,
      vfx: [shell(20 + k, 12 + (k === 1 || k === 2 ? 1 : 0), k === 2 ? BRASS2 : BRASS)], ms: k === 3 ? 160 : 260 })) },
    // Reading: his list of bounties held up, a name crossed out with each look.
    read: keys(true, [1, 2, 3, 3].map((n, k) => ({ view: BARE, rh: [23, 17], head: [1, 1], blink: k === 3 ? 1 : 0,
      vfx: list(20, 10, n), ms: k === 3 ? 200 : 500 }))),
    // Asking: he pushes the shades up his beak with one finger and tilts his head.
    question: keys(true, [
      { view: BARE, ms: 160 },
      { view: BARE, rh: [19, 4], in: 1, fx: [["ask", 16, -8, BRASS]], ms: 160 },
      { view: BARE, rh: [19, 3], head: [1, 1], fx: [["ask", 16, -8, FLASH]], ms: 500 },
      { view: BARE, rh: [19, 3], head: [1, 1], blink: 1, fx: [["ask", 16, -8, BRASS]], ms: 140 },
      { view: BARE, in: 1, ms: 260 },
    ]),
    // Listening (your voice): turned to you, a notebook in one glove and a pencil in the other; he writes
    // down what you say, a mark at a time, and nods once.
    listen: keys(true, [0, 1, 2, 3, 4, 5].map((n) => ({ view: FRONT, lh: [8, 18], rh: [12, 16], head: [0, n === 3 ? 1 : 0],
      vfx: [...pad(8, 15, n), pencil(10 + (n % 3), 16 + (n % 2))], blink: n === 5 ? 1 : 0, ms: n === 3 ? 360 : 260 }))),
    // Speaking: turned to you, flat and short; the collar flicks on each word and he counts the terms
    // off on his glove: one, two, three.
    speak: keys(true, [
      { view: FRONT, rh: [22, 12, 1], ...SCARF(1), fx: [["talk", 16, -7, SAND]], ms: 200 },
      { view: FRONT, rh: [22, 12, 1], fx: [["talk", 16, -7, BRASS]], vfx: [["dots", WHITE, 22, 10]], ms: 200 },
      { view: FRONT, rh: [22, 12, 1], ...SCARF(1), fx: [["talk", 16, -7, SAND]], vfx: [["dots", WHITE, 22, 10, 23, 10]], ms: 200 },
      { view: FRONT, rh: [22, 12, 1], vfx: [["dots", WHITE, 21, 10, 22, 10, 23, 10]], ms: 260 },
      { view: FRONT, blink: 1, ms: 120 }, { view: FRONT, ms: 300 },
    ]),
    // Dancing: in time with a heel-tap he spins the revolver round one finger, out at his side.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => P(LH(4, 18), REV, { legs: k % 2 ? [] : [TAP], vfx: rev(4, 18, k),
      fx: k === 0 ? [["spark", 17, 34, FLASH]] : [], ms: 150 })) },
    // Swallowing (a dropped file): a pull from a hip flask, behind the collar, and a hard blink after it.
    swallow: keys(false, [
      { view: BARE, rh: [22, 15], vfx: flask(21, 12), ms: 200 },
      { view: BARE, rh: [21, 9], head: [0, -1], ...SCARF(-1), in: 1, vfx: flask(20, 6), ms: 320 },
      { view: BARE, rh: [22, 15], in: 1, vfx: flask(21, 12), ms: 120 },
      { view: BARE, band: 1, blink: 1, ms: 200 }, { view: BARE, blink: 1, ms: 160 }, { view: BARE, ms: 400 },
    ]),
    // Preening: he polishes his shades with a white handkerchief until they shine.
    preen: keys(false, [
      { view: BARE, ms: 120 },
      ...[0, 1, 2, 3].map((k) => ({ view: BARE, rh: [12 + (k % 2) * 4, 4], head: [0, 1], vfx: [["dots", WHITE, 12 + (k % 2) * 4, 5, 13 + (k % 2) * 4, 5]], ms: 180 })),
      { view: BARE, ...GLINT, fx: [["star", 16, 1, WHITE]], in: 1, ms: 300 },
      { view: BARE, ms: 400 },
    ]),
    // Startled: his finger slips and the carbine goes off straight up out of the tile; he flinches.
    startle: { loop: false, frames: [
      { dy: -2, vfx: [["dots", FLASH, 22, -1, 23, -2, 22, -3], ["dots", WHITE, 22, -2]], fx: [["bang", 12, -8, FLASH]], ms: 110 },
      { dy: -1, vfx: [smoke(22, -4, 2)], fx: [["bang", 12, -8, FLASH]], ms: 160 },
      { head: [-1, 1], vfx: [smoke(22, -7, 1)], ms: 300 }, { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Basking: turned to the sun, the sun burning in his shades. He
    // does not move.
    sun: { loop: true, frames: [0, 1].map((k) => F({ view: FRONT, head: [0, -1], recolor: { l: k ? LENS2 : "#ff8a3a" },
      vfx: [["dots", "#ffe08a", 25, -6, 26, -7, 27, -6, 26, -5, 26, -6]], fx: k ? [["star", 14, 3, WHITE]] : [], ms: 900 })) },
    // Threatening: the revolver out of the holster and level at you, the carbine still on his shoulder,
    // the shades red; the hammer comes back.
    threat: { loop: true, frames: [
      P(LH(19, 14), REV, { recolor: { l: RED }, glow: 1, vfx: rev(19, 14), ms: 360 }),
      P(LH(19, 14), REV, { recolor: { l: RED }, vfx: [...rev(19, 14), ["dots", WHITE, 19, 13]], fx: [["vein", 18, -7, RED]], ms: 120 }),
      P(LH(20, 14), REV, { dx: 1, recolor: { l: RED }, vfx: rev(20, 14), fx: [["vein", 18, -7, RED]], ms: 90 }),
      P(LH(19, 14), REV, { recolor: { l: "#8a2a2a" }, vfx: rev(19, 14), ms: 320 }),
    ] },
    // Gaping (a file held over him): he holds his coin sack up by its string, open, to catch it, looking up.
    gape: keys(true, [
      { view: BARE, rh: [24, 3], head: [0, -1], vfx: sack(4), ms: 360 },
      { view: BARE, rh: [24, 2], head: [0, -1], vfx: sack(3), ms: 200 },
      { view: BARE, rh: [24, 3], head: [0, -1], blink: 1, vfx: sack(4), ms: 140 },
    ]),
    fly: { loop: true, frames: GK.rise([shell(9, 33), shell(16, 34)]) },
    // Editing: he thumbs loose rounds into the loops inside his coat, one at a time, counting.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [12 + k, 15 + k], head: [-1, 1],
      vfx: [shell(12 + k, 13 + k, k === 3 ? BRASS2 : BRASS)], blink: k === 3 ? 1 : 0, ms: 240 })) },
    // Planning: the map held flat at his chest; his knife comes down and pins the spot.
    plan: keys(true, [
      { view: BARE, lh: [14, 15], rh: [23, 8], head: [0, 1], vfx: [...map(false), ["dots", STEEL, 23, 6, 23, 7]], ms: 360 },
      { view: BARE, lh: [14, 15], rh: [21, 11], head: [0, 1], vfx: [...map(false), ["dots", STEEL, 21, 12, 21, 13]], ms: 90 },
      { view: BARE, lh: [14, 15], rh: [20, 13], head: [0, 1], vfx: [...map(true), ["dots", STEEL, 20, 14]], fx: [["spark", 20, 14, WHITE]], ms: 460 },
      { view: BARE, lh: [14, 15], rh: [20, 13], head: [0, 1], blink: 1, vfx: [...map(true), ["dots", STEEL, 20, 14]], ms: 160 },
    ]),
    // A helper sent: he takes out Tick, the clockwork hound, winds the key on its back three turns and
    // sets it down; it ticks off to its place and puts its nose to the ground. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [25, 21], head: [1, 1], vfx: tick(23, 1), ms: 220 }),
      ...[0, 1, 2].map((k) => F({ view: BARE, rh: [26 + (k % 2), 25 - (k % 2)], head: [1, 1], vfx: [...tick(23, 1), ["dots", WHITE, 27, 26 - k]], ms: 160 })),
      F({ view: BARE, head: [1, 0], vfx: tick(24, 0), ms: 140 }),
      F({ view: BARE, head: [1, 0], vfx: tick(25, 1), ms: 140 }),
      F({ view: BARE, head: [1, 0], vfx: tick(26, 0), ms: 300 }),
      F({ view: BARE, blink: 1, vfx: tick(26, 1), ms: 400 }),
    ] },
    // The web: his shades' sight rings telescope out ring by ring to see across the whole country.
    web: { loop: true, frames: [
      F({ view: BARE, head: [1, 0], ms: 200 }),
      F({ view: BARE, rh: [20, 6], head: [1, 0], vfx: [["ring", 20, 5, 1, 1, LENS, false]], ms: 140 }),
      F({ view: BARE, rh: [21, 6], head: [1, 0], vfx: [["ring", 20, 5, 1, 1, LENS, false], ["ring", 23, 5, 2, 2, LENS, false]], ms: 140 }),
      F({ view: BARE, rh: [22, 6], head: [1, 0], vfx: [["ring", 20, 5, 1, 1, LENS, false], ["ring", 23, 5, 2, 2, LENS, false], ["ring", 27, 5, 3, 3, LENS2, false]], ms: 300 }),
      F({ view: BARE, ...GLINT, head: [1, 0], glow: 1, vfx: [["ring", 27, 5, 3, 3, LENS2, false]], fx: [["star", 31, 0, WHITE]], ms: 320 }),
      F({ view: BARE, blink: 1, ms: 240 }),
    ] },

    // Context nearly full: the job got heavy. Turned to you, the shades fog over; he wipes them with a
    // glove and they fog again.
    heavy: keys(true, [
      { view: FRONT, ...SCARF(1), head: [0, 1], band: 1, recolor: { l: FOG }, ms: 600 },
      { view: FRONT, ...SCARF(1), rh: [12, 3], head: [0, 1], band: 1, recolor: { l: FOG }, in: 1, ms: 180 },
      { view: FRONT, ...SCARF(1), rh: [16, 3], head: [0, 1], band: 1, recolor: { l: LENS }, ms: 180 },
      { view: FRONT, ...SCARF(1), head: [0, 1], band: 1, recolor: { l: LENS }, in: 1, fx: [["drop", 18, 3]], ms: 400 },
      { view: FRONT, ...SCARF(1), head: [0, 2], band: 2, recolor: { l: FOG }, blink: 1, ms: 900 },
    ]),
    // A tool failed and the job goes on: a case sticks. He racks the lever down, knocks the stuck case
    // out with the heel of his glove, thumbs in a fresh round, racks it shut.
    stumble: { loop: false, frames: [
      P(LEVEL(), BRACE, { head: [1, 0], ms: 160 }),
      P(LEVEL(), BRACE, { head: [1, 0], fx: [["dot", 30, 10]], ms: 220 }),
      { gear: [0, 2], head: [1, 1], ms: 140 },
      P(LH(19, 12), { gear: [0, 2], head: [1, 1], ms: 120 }),
      P(LH(21, 10), { gear: [0, 2], head: [1, 1], vfx: [shell(22, 7, BRASS2)], ms: 100 }),
      P(LH(19, 12), { gear: [0, 2], head: [1, 1], vfx: [shell(25, 14)], ms: 120 }),
      P(LH(20, 11), { gear: [0, 2], head: [1, 1], vfx: [shell(21, 10), ["dots", BRASS, 26, 35, 27, 35]], ms: 200 }),
      { gear: [0, 0], vfx: [["dots", BRASS, 26, 35, 27, 35]], fx: [["spark", 22, 11, WHITE]], ms: 120 },
      { head: [1, 0], vfx: [["dots", BRASS, 26, 35, 27, 35]], ms: 600 },
    ] },
    // Before he sleeps: a stretch, arms up, then he folds his arms and the shades go dark.
    yawn: keys(false, [
      { view: BARE, ms: 200 },
      { view: BARE, lh: [4, 4], rh: [23, 4], head: [0, -1], in: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [18, 21], dy: 1 }], ms: 560 },
      { view: BARE, lh: [4, 4], rh: [23, 4], head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [18, 21], dy: 1 }], ms: 360 },
      { view: BARE, ...FOLD, in: 1, ms: 300 },
      { view: BARE, ...FOLD, shut: 1, head: [0, 1], ms: 900 },
    ]),
    // The user stopped him: turned to you, one palm up ("fine"), then he holds it out and rubs two
    // fingers on his thumb: the time so far is still paid for.
    stopped: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, rh: [23, 11, 1], in: 1, ms: 360 },
      { view: FRONT, rh: [23, 11, 1], blink: 1, ms: 120 },
      { view: FRONT, rh: [24, 16, 1], in: 1, ms: 200 },
      { view: FRONT, rh: [24, 16], vfx: [["dots", BRASS2, 24, 14]], ms: 140 },
      { view: FRONT, rh: [24, 16, 1], ms: 140 },
      { view: FRONT, rh: [24, 16], vfx: [["dots", BRASS2, 24, 14]], ms: 140 },
      { view: FRONT, rh: [24, 16, 1], ms: 500 },
    ]),
    // Out of turns until the plan resets: he stacks his coins on the ground in towers, counting, a boot
    // tapping.
    waiting: { loop: true, frames: [1, 2, 3, 4, 5, 6].map((n, k) => F({ view: BARE, rh: [24, 24 - Math.min(n, 4)], head: [1, 2],
      legs: k % 2 ? [TAP] : [], vfx: [...stack(24, Math.min(n, 4)), ...stack(27, Math.max(0, n - 4))], blink: k === 5 ? 1 : 0, ms: 360 })) },
    // The checks passed: turned to you, he bites the gold coin to test it, and it is real: a glint.
    celebrate: keys(false, [
      { view: FRONT, rh: [22, 14], vfx: coin(21, 11, 0), ms: 200 },
      { view: FRONT, rh: [21, 10], ...SCARF(-1), in: 1, vfx: coin(19, 7, 0), ms: 300 },
      { view: FRONT, rh: [21, 10], ...SCARF(-1), head: [0, 1], vfx: coin(19, 7, 0), ms: 200 },
      { view: FRONT, rh: [23, 9], vfx: coin(22, 5, 1), fx: [["star", 25, 4, WHITE]], glow: 1, ms: 360 },
      { view: FRONT, rh: [23, 9], blink: 1, vfx: coin(22, 5, 0), ms: 140 },
      { view: FRONT, in: 1, ms: 400 },
    ]),
    // The checks failed: the bounty is off. He tears the wanted poster in two and lets the halves drop.
    cops: { loop: true, frames: [
      F({ view: BARE, lh: [19, 15], rh: [25, 15], head: [1, 1], vfx: poster(19, 10, false), ms: 400 }),
      F({ view: BARE, lh: [18, 15], rh: [27, 14], head: [1, 1], vfx: poster(19, 10, true), fx: [["vein", 18, -7, RED]], ms: 160 }),
      F({ view: BARE, head: [1, 2], vfx: [...pix(18, 22, ["ppp", "pkp"], { p: PAPER, k: "#5a3418" }), ...pix(24, 25, ["pp", "rp"], { p: PAPER, r: RED })], ms: 200 }),
      F({ view: BARE, head: [1, 2], band: 1, vfx: [...pix(18, 33, ["ppp", "pkp"], { p: PAPER, k: "#5a3418" }), ...pix(25, 34, ["pp"], { p: PAPER })], ms: 700 }),
    ] },
    // An answer about to run out of time: turned to you, he holds up a small hourglass, the sand nearly
    // through; he taps it, and the "!" burns.
    hurry: keys(true, [
      { view: FRONT, rh: [22, 13], vfx: [...glass(20, 7, 2), bang(14, -8, BRASS)], ms: 300 },
      { view: FRONT, rh: [22, 13], legs: [TAP], vfx: [...glass(20, 7, 1), bang(14, -8, FLASH)], ms: 260 },
      { view: FRONT, rh: [22, 13], lh: [19, 9], vfx: [...glass(20, 7, 1), bang(14, -8, BRASS)], fx: [["spark", 21, 6, WHITE]], ms: 160 },
      { view: FRONT, rh: [22, 13], legs: [TAP], vfx: [...glass(20, 7, 0), bang(14, -8, FLASH)], ms: 300 },
    ]),
    // His clockwork at work beside him: Tick, then Tock, then Pip.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = GK.bird("melambrotus");
  HEADS[NAME] = { rows: [
    "..vvvv...", ".SZllZZ..", ".yyyyyy..", ".yykekybb", ".yyyyybbB", "...RHR...",
  ], pal: { v: "#4a5464", S: "#2a2226", Z: "#e0b048", l: "#5a8aa0", y: "#f0b440", k: INK, e: "#d83a2a", b: "#e8e8e8", B: "#7e4e26", R: "#b82e2a", H: "#b82e2a" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
