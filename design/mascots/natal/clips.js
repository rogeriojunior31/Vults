// The Christmas flock's clips (NEW-WARRIOR.md, in ../warriors/v3), after bodies.js. Three of them, each
// in his own manner in every clip: the Courier, a big jolly king vulture who rings his bell and hands
// out parcels from his sack; the Tinker, a quick little Egyptian vulture who fixes everything with his
// hammer; the Caroler, a calm bearded vulture who sings with his lantern held high. Snow falls on all
// of them; nothing here is drawn outside the tile (x -2 to 33, y -8 to 35; AW wide for a signature).
{
  const SNOW = "#f4f6fb", SNOW2 = "#c8d4e8", GOLD = "#f2d98a", GOLD2 = "#d0a64a", INK = "#0c0a10";
  const RED = "#e8463c", RED2 = "#a82630", GREEN = "#4ac86a", GREEN2 = "#1e6a38", WOOD = "#9a6a3a", WOOD2 = "#5e4024";
  const P = mergeOf(["drop", "draw", "vfx", "fx", "moves", "legs"]);
  const one = (frames, loop = true) => ({ loop, frames });
  // A picture of cells: each char its colour, kept whole when a brute's scale moves it.
  const pic = (x0, y0, rows, colours) => {
    const by = {};
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (colours[ch]) (by[ch] ??= []).push(x0 + x, y0 + y); }));
    return Object.entries(by).map(([ch, xy]) => ["dots", colours[ch], ...xy]);
  };
  // Snow drifting down, a few flakes, placed by frame so it falls between frames.
  const snow = (f, x0 = -1, w = 34) => [["dots", SNOW, ...[0, 1, 2, 3, 4].flatMap((i) => [x0 + ((i * 7 + 3) % w), ((i * 11 + f * 3) % 30) - 6])]];
  // The props every one of them may hold.
  const gift = (x, y, a = RED, b = GREEN) => pic(x, y, [".y.y.", "aayaa", "AAyAA", "aayaa"], { y: GOLD, a, A: a === RED ? RED2 : GREEN2 });
  const bell = (x, y, swing = 0) => pic(x, y, [["..k..", ".yYy.", ".yYy.", "yYYYy", "..o.."], [".k...", "..yYy", ".yYYy", "yYYYy", "...o."], ["...k.", "yYy..", "yYYy.", "yYYYy", ".o..."]][swing], { k: "#6a4c2e", y: GOLD, Y: GOLD2, o: "#8a6a2a" });
  const cane = (x, y) => pic(x, y, [".rw", "w.r", "r..", "w..", "r.."], { r: RED, w: SNOW });
  const cookie = (x, y, bit) => pic(x, y, bit ? [".cc", "cdc", "cc."] : ["cc.", "cdc", ".cc"].map((r, i) => (i ? r : "ccc")), { c: "#c8823a", d: "#7a4a2a" });
  const scroll = (x, y, open) => pic(x, y, open ? ["wwwwww", "pkpkpp", "pppppp", "pkkpkp", "pppppp", "pkpkkp", "wwwwww"] : ["ww", "pp", "pp", "ww"], { w: "#c8a06a", p: "#f4ecd4", k: "#6a5a4a" });
  const flake = (x, y, c = SNOW) => pic(x, y, [".c.", "ccc", ".c."], { c });
  const ball = (x, y) => pic(x, y, [".s.", "sSs", ".s."], { s: SNOW, S: SNOW2 });
  // The leap into a flight, in three beats: down into the knees, a spring off both feet, the legs
  // tucked at the top (where the engine burns him into his bird); and the landing taken in the knees.
  // `own` adds each one's gear to a beat: crouch, spring, top, land.
  const leap = (back, front, own = {}) => {
    const tuck = (n) => ({ legs: [{ ...back, dy: -n }, { ...front, dy: -n }] });
    const feet = (x0, x1) => [["puff", x0, 34, 1], ["puff", x1, 34, 1]];
    return {
      loop: true,
      frames: [
        { band: 1, ms: 140 },
        { sink: { by: 2 }, band: 1, lean: -1, ...own.crouch, ms: 220 },
        { dy: -2, lean: 1, vfx: feet(back.cols[0], front.cols[1]), ...own.spring, ms: 80 },
        { dy: -5, lean: 1, ...tuck(1), ...own.spring, ms: 100 },
        { dy: -8, ...tuck(3), ...own.top, ms: 200 },
      ],
      land: [
        { dy: -5, ...tuck(2), ...own.top, ms: 90 },
        { dy: -2, ...tuck(1), ms: 70 },
        { sink: { by: 3 }, band: 1, lean: 1, vfx: feet(back.cols[0] - 2, front.cols[1] + 2), ...own.land, ms: 150 },
        { sink: { by: 1 }, band: 1, ms: 130 },
        { dy: -1, ms: 90 },
        { ms: 500 },
      ],
    };
  };
  // Every clip breathes: a frame that moves nothing of the body gets the chest dropped or the weight
  // shifted, in turn, so no pose is held stiff. Frames with a drawn arm keep still (the arm is drawn
  // from a fixed shoulder); a one-shot's last frame is the rest it ends on.
  const BODY = ["band", "lean", "dy", "dx", "sink", "legs", "draw"];
  const alive = (frames, loop = true) => frames.map((fr, i) => {
    if (BODY.some((k) => fr[k] != null) || (!loop && i === frames.length - 1)) return fr;
    return [fr, { ...fr, band: 1 }, { ...fr, lean: -1 }, { ...fr, band: 1, lean: -1 }][i % 4];
  });
  const breathe = (set) => {
    for (const [name, clip] of Object.entries(set)) if (name !== "fly" && !name.startsWith("crew") && clip.frames) clip.frames = alive(clip.frames, clip.loop);
  };

  // ── The Yule Courier: jolly, loud and generous. His bell is his voice; his sack gives a parcel for
  // every good thing. He moves big: a belly that bounces, a laugh that shakes him.
  {
    const NAME = "Yule Courier";
    RAMPS.yuleCoat = ["#4a1018", "#741a24", "#a82630", "#d63a36"];
    RAMPS.yuleMitten = ["#12381f", "#1a5232", "#2a7a46", "#3a9a5a"];
    const tx = 17, ty = -1;
    // His near arm off the coat, from the shoulder to a mitten at (x, y).
    const ARM = gloveArm("yuleCoat", "yuleMitten")(13, 14, { chars: "mM", rows: [14, 18], cols: [13, 18], to: "C" });
    const HO = (x, y) => ["talk", x, y, RED];
    const BACK = { rows: [33, 35], cols: [8, 15] }, FRONT = { rows: [33, 35], cols: [16, 23] };
    const shake = (f, n) => SHAKE(f, n, 90);

    // Signature: he swings the sack off his back and a parcel flies out, then another, in a shower of snow.
    ACTIONS[NAME] = [
      P(ARM(18, 10), { gear: [1, -1], ms: 200 }),
      P(ARM(20, 6), { gear: [2, -2], lean: -1, ms: 140 }),
      P(ARM(26, 12), { lean: 1, vfx: [...gift(30, 6), ["trail", 22, 8, 29, 7, SNOW2]], ms: 120 }),
      P(ARM(26, 12), { lean: 1, vfx: [...gift(40, 2), ...gift(30, 8, GREEN, RED), ...snow(1, 24, 30)], fx: [HO(tx + 9, ty + 2)], ms: 160 }),
      P(ARM(24, 14), { vfx: [...gift(50, 10), ...gift(40, 12, GREEN, RED), ...snow(2, 24, 36)], fx: [HO(tx + 9, ty + 2)], ms: 180 }),
      P(ARM(20, 16), { vfx: [...gift(56, 28), ...gift(48, 28, GREEN, RED), ["puff", 58, 33, 2]], ms: 260 }),
      { vfx: [...gift(56, 28), ...gift(48, 28, GREEN, RED)], ms: 500 },
    ];
    RUN[NAME] = { back: BACK, front: FRONT, top: 21, dust: [8, 20], extra: { gear: [0, 1] } };
    // Done: the bell rung high, a star bursts over him and he laughs till his belly shakes.
    DONE[NAME] = [
      P(ARM(22, 2), { vfx: bell(20, -4), ms: 160 }),
      P(ARM(23, 1), { vfx: [...bell(21, -5, 1), ["arc", 23, -3, 4, -150, -30, GOLD, 1]], glow: 1, ms: 140 }),
      P(ARM(21, 2), { vfx: [...bell(19, -4, 2), ["burst", 23, -5, 4, GOLD]], fx: [["star", 6, -6]], glow: 1, ms: 160 }),
      ...shake(P(ARM(18, 18), { band: 1, fx: [HO(tx + 9, ty + 2), ["star", 6, -6]] }), 4),
      { fx: [["star", 6, -6]], ms: 700 },
    ];
    SLEEP[NAME] = [
      { head: [0, 2], band: 1, blink: 1, gear: [0, 1], fx: Z(tx, ty), vfx: snow(0), ms: 1400 },
      { head: [0, 2], blink: 1, gear: [0, 1], fx: ZZ(tx, ty), vfx: snow(1), ms: 1400 },
    ];
    // Approval: he holds out a parcel to you and waits, the bell's "!" above.
    APPROVAL[NAME] = [
      P(ARM(26, 16), { vfx: gift(25, 12), fx: [B(tx, ty)], ms: 500 }),
      P(ARM(26, 15), { vfx: gift(25, 11), fx: [B(tx, ty)], glow: 1, ms: 400 }),
      P(ARM(26, 16), { vfx: gift(25, 12), blink: 1, fx: [B(tx, ty)], ms: 120 }),
    ];
    // Search: he digs in his sack, one parcel out after another, and peers at each tag.
    SEARCH[NAME] = [
      { head: [-1, 1], gear: [1, 0], ms: 300 },
      { head: [-1, 1], gear: [1, -1], vfx: gift(1, 2), ms: 220 },
      P(ARM(27, 14), { head: [1, 0], vfx: gift(26, 10, GREEN, RED), ms: 500 }),
      P(ARM(27, 14), { head: [1, 0], blink: 1, vfx: gift(26, 10, GREEN, RED), ms: 120 }),
      { head: [-1, 1], gear: [1, -1], vfx: gift(1, 2, GREEN, RED), ms: 300 },
    ];
    // Fail: the sack's seam splits, parcels tumble out and he sits in the snow among them.
    FAIL[NAME] = [
      { gear: [0, 1], fx: [B(tx, ty)], ms: 200 },
      { gear: [0, 2], vfx: [...gift(-1, 18), ["burst", 2, 18, 3, "#c8a06a"]], ms: 120 },
      { sink: { by: 3 }, vfx: [...gift(-2, 30), ...gift(24, 31, GREEN, RED), ["puff", 2, 34, 2]], ms: 200 },
      ...DOWN(tx, ty + 3, { sink: { by: 3 }, head: [0, 1], vfx: [...gift(-2, 30), ...gift(24, 31, GREEN, RED)] }),
    ];
    // Hello: he raises the mitten and rings the bell twice.
    HELLO[NAME] = [
      P(ARM(22, 6), { ms: 200 }),
      P(ARM(23, 5), { vfx: bell(22, 4, 1), fx: [["heart", tx + 9, ty + 2]], ms: 200 }),
      P(ARM(21, 5), { vfx: bell(20, 4, 2), ms: 200 }),
      P(ARM(23, 5), { vfx: bell(22, 4, 1), fx: [["heart", tx + 9, ty + 1]], ms: 200 }),
      { blink: 1, ms: 120 }, { ms: 500 },
    ];

    UNIQUE[NAME] = {
      // Think: he strokes his fur collar, looking up, the dots of a plan.
      think: one([
        P(ARM(20, 12), { head: [0, -1], ms: 600 }),
        P(ARM(20, 12), { head: [0, -1], fx: [["dot", tx + 5, ty + 2]], ms: 400 }),
        P(ARM(20, 13), { head: [0, -1], fx: [["dot", tx + 5, ty + 2], ["dot", tx + 7, ty + 1]], ms: 400 }),
        P(ARM(20, 12), { head: [0, -1], fx: [["dot", tx + 5, ty + 2], ["dot", tx + 7, ty + 1], ["dot", tx + 9, ty]], ms: 600 }),
        P(ARM(20, 12), { blink: 1, ms: 120 }),
      ]),
      // Read: the list, nice and naughty, checked line by line.
      read: one([0, 1, 2, 3].map((k) => P(ARM(24, 16), { head: [0, 1], vfx: scroll(22, 12 + (k === 3 ? 1 : 0), 1), ...(k === 2 ? { blink: 1 } : {}), ms: k === 2 ? 110 : 500 }))),
      question: one([
        { head: [1, 0], fx: [["ask", tx, ty, RED]], ms: 800 },
        P(ARM(20, 10), { head: [1, 0], fx: [["ask", tx, ty, RED]], ms: 500 }),
        { head: [1, 0], blink: 1, fx: [["ask", tx, ty, RED]], ms: 120 },
      ]),
      // Listen: a mitten cupped to his ear, sleigh bells far off.
      listen: one([0, 1, 2].map((k) => P(ARM(16, 6), { head: [-1, 0], vfx: [["arc", 28, 6, 2 + 2 * k, -60, 60, GOLD, 1]], ms: 340 }))),
      // Speak: a hearty "ho", the belly bouncing.
      speak: one([
        { fx: [HO(tx + 9, ty + 3)], ms: 180 }, { band: 1, fx: [HO(tx + 9, ty + 3)], ms: 160 },
        { fx: [HO(tx + 9, ty + 2)], ms: 180 }, { band: 1, ms: 160 }, { blink: 1, ms: 110 },
      ]),
      // Swallow: a cookie, two bites, crumbs.
      swallow: one([
        P(ARM(24, 10), { vfx: cookie(24, 8), ms: 300 }), P(ARM(24, 10), { head: [1, 0], vfx: cookie(24, 8, 1), ms: 160 }),
        P(ARM(22, 14), { head: [0, -1], vfx: [["dots", "#c8823a", 23, 12, 25, 14]], ms: 240 }), { band: 1, ms: 200 }, { blink: 1, ms: 120 }, { ms: 400 },
      ], false),
      // Preen: he brushes the snow off his hat and straightens it.
      preen: one([
        P(ARM(17, 2), { vfx: [["dots", SNOW, 18, -2, 20, -3]], ms: 260 }),
        P(ARM(19, 1), { head: [0, 1], vfx: [["dots", SNOW, 22, 1, 24, 3]], ms: 200 }),
        P(ARM(17, 2), { head: [0, 1], ms: 200 }), { blink: 1, ms: 120 }, { ms: 400 },
      ], false),
      startle: one([
        { dy: -3, gear: [0, -2], fx: [B(tx, ty)], vfx: gift(-1, 0), ms: 120 }, { dy: -1, fx: [B(tx, ty)], vfx: gift(-1, 18), ms: 140 },
        { fx: [B(tx, ty)], vfx: gift(-1, 30), ms: 400 }, { blink: 1, ms: 120 }, { ms: 400 },
      ], false),
      // Sun: the winter sun on his face, eyes shut, warming the mitten.
      sun: one([
        { head: [0, -1], lean: -1, blink: 1, fx: [["star", 2, -6]], ms: 900 },
        { head: [0, -1], lean: -1, blink: 1, band: 1, fx: [["spark", 2, -6]], vfx: snow(0), ms: 900 },
      ]),
      // Threat: the sack swung up like a club, eyes hard.
      threat: one([
        { lean: 1, gear: [2, -3], glow: 1, fx: [["vein", tx + 8, ty + 1]], ms: 500 },
        { lean: 1, gear: [2, -4], band: 1, dx: 1, glow: 1, fx: [["vein", tx + 8, ty + 1]], ms: 160 },
        { lean: 1, gear: [2, -3], glow: 1, ms: 400 },
      ]),
      gape: one([{ head: [0, -1], lean: -1, ms: 500 }, { head: [0, -1], lean: -1, vfx: snow(2), ms: 400 }, { head: [0, -1], lean: -1, blink: 1, ms: 120 }, { lean: -1, ms: 400 }]),
      // Fly: a big hop, the sack bouncing behind.
      // Fly: a big man's leap, the sack swung down for the spring and flying up behind him.
      fly: leap(BACK, FRONT, { crouch: { gear: [0, 2] }, spring: { gear: [0, 1], vfx: snow(1) }, top: { gear: [-1, -2], fx: [HO(tx + 9, ty + 2)] }, land: { gear: [0, 2] } }),
      // Edit: he wraps a parcel, the ribbon pulled tight.
      edit: one([
        P(ARM(24, 20), { head: [0, 1], vfx: gift(23, 19), ms: 300 }),
        P(ARM(27, 18), { head: [0, 1], vfx: [...gift(23, 19), ["trail", 25, 19, 28, 17, GOLD]], ms: 200 }),
        P(ARM(24, 20), { head: [0, 1], vfx: gift(23, 19, GREEN, RED), ms: 300 }),
      ]),
      // Plan: the route laid out on the scroll, a finger on each stop.
      plan: one([0, 1, 2].map((k) => P(ARM(22 + k * 2, 16), { head: [0, 1], vfx: [...scroll(21, 14, 1), ["dots", RED, 22 + k * 2, 16]], ms: 420 }))),
      // Subagent: a parcel handed off to a little helper who runs off with it.
      subagent: one([
        P(ARM(26, 22), { vfx: [...gift(25, 20), ...pic(29, 29, [".k.", "kkk", "k.k"], { k: WOOD2 })], ms: 400 }),
        { vfx: [...gift(29, 24), ...pic(29, 28, [".k.", "kkk", "k.k"], { k: WOOD2 })], ms: 300 },
        { vfx: [...gift(31, 25), ...pic(31, 29, [".k.", "kkk", ".k."], { k: WOOD2 }), ["puff", 29, 33, 1]], ms: 300 },
      ]),
      // Web: he reads the sky for the weather, the north star bright.
      web: one([
        { head: [0, -1], fx: [["star", 26, -6]], ms: 500 },
        { head: [1, -1], fx: [["spark", 26, -6]], vfx: snow(1), ms: 400 },
        { head: [1, -1], blink: 1, fx: [["star", 26, -6]], ms: 120 },
      ]),
      // Dance: a jig, the bell in hand, belly bouncing.
      dance: one([0, 1, 2, 3].map((k) => P(ARM(22, 4 + (k % 2)), { dx: k < 2 ? 1 : -1, band: k % 2, legs: [{ ...(k % 2 ? BACK : FRONT), dy: -2 }], vfx: bell(21, 3 + (k % 2), 1 + (k % 2)), fx: [["note", k < 2 ? 2 : 26, -4]], ms: 200 }))),
      heavy: one([{ band: 1, sink: { by: 1 }, gear: [0, 1], ms: 500 }, { band: 1, sink: { by: 1 }, gear: [0, 1], blink: 1, ms: 120 }, { band: 1, sink: { by: 1 }, ms: 400 }]),
      stumble: one([{ lean: 1, dx: 1, gear: [1, 0], ms: 180 }, { lean: 1, dx: 2, legs: [{ ...FRONT, dy: -2 }], vfx: [["puff", 22, 34, 1]], ms: 160 }, { dx: 1, ms: 200 }, { ms: 300 }], false),
      yawn: one([{ head: [0, -1], ms: 500 }, P(ARM(20, 8), { head: [0, -2], ms: 700 }), { head: [0, 2], band: 1, blink: 1, ms: 800 }], false),
      stopped: one([P(ARM(26, 12), { ms: 300 }), P(ARM(26, 12), { blink: 1, ms: 120 }), { ms: 600 }], false),
      // Waiting: he taps a boot and checks the pocket watch.
      waiting: one([
        { legs: [{ ...FRONT, dy: -1 }], ms: 220 }, { ms: 220 },
        P(ARM(22, 16), { head: [0, 1], vfx: pic(21, 14, [".g.", "gyg", ".g."], { g: GOLD2, y: "#fff8e0" }), ms: 500 }),
      ]),
      celebrate: one([
        P(ARM(22, 1), { dy: -2, vfx: [...bell(21, -5, 1), ["burst", 23, -4, 3, GOLD]], glow: 1, ms: 200 }),
        P(ARM(22, 2), { vfx: [...bell(21, -4, 2), ...snow(1)], fx: [HO(tx + 9, ty + 2)], ms: 200 }),
        { fx: [["star", 4, -6], ["star", 28, -6]], ms: 600 },
      ], false),
      // Cops: the bell rung as an alarm, red and gold.
      cops: one([P(ARM(22, 4), { vfx: [...bell(21, 3, 1), ["burst", 23, 3, 2, RED]], ms: 160 }), P(ARM(22, 4), { vfx: [...bell(21, 3, 2), ["burst", 23, 3, 2, GOLD]], ms: 160 })]),
      hurry: one([{ dx: 1, lean: 1, gear: [0, 1], legs: [{ ...FRONT, dy: -2 }], ms: 130 }, { lean: 1, legs: [{ ...BACK, dy: -2 }], vfx: [["puff", 8, 34, 1]], ms: 130 }]),
    };
    // His crew: reindeer fawns, small and brown, a red nose each.
    const fawn = (x, f) => pic(x, 26, [f ? "b...b" : ".b.b.", ".bbb.", "..hhr", "bbbb.", "b..b."], { b: "#8a5a32", h: "#6a4228", r: RED });
    breathe(UNIQUE[NAME]);
    for (const T of [APPROVAL, SEARCH, HELLO, SLEEP]) T[NAME] = alive(T[NAME]);
    const crew = (n) => ({ loop: true, cw: AW, frames: [0, 1].map((f) => ({ vfx: [...fawn(32 + f, f), ...(n >= 2 ? fawn(40, 1 - f) : []), ...(n === 3 ? fawn(48 - f, f) : [])], ms: 280 })) });
    Object.assign(UNIQUE[NAME], { crew1: crew(1), crew2: crew(2), crew3: crew(3) });
  }

  // ── The Tinsel Tinker: small, quick, never still. His hammer is how he thinks; every problem is a
  // toy to fix. Sparks, springs and tinsel everywhere he goes.
  {
    const NAME = "Tinsel Tinker";
    const tx = 14, ty = -1;
    const TAP = (n) => ({ gear: [0, -n] });
    const SPARKS = (x, y) => [["burst", x, y, 2, GOLD]];
    const BACK = { rows: [28, 35], cols: [8, 13] }, FRONT = { rows: [28, 35], cols: [14, 21] };
    const toy = (x, y, k = 0) => pic(x, y, [["..h..", ".rrr.", ".bbb.", ".b.b."], [".h...", "rrr..", "bbb..", "b.b.."]][k], { h: "#2a2422", r: RED, b: "#2e5aa8" });
    const spring = (x, y) => pic(x, y, ["ss", ".s", "s.", ".s"], { s: "#b4bccb" });
    const tinsel = (x, y) => pic(x, y, ["g.y.g.y", ".y.g.y."], { g: GOLD, y: SNOW2 });

    // Signature: hammer up, three quick strikes on a little toy, sparks, and it marches off on its own.
    ACTIONS[NAME] = [
      { gear: [0, -3], lean: -1, vfx: toy(26, 31), ms: 160 },
      { gear: [1, 2], lean: 1, vfx: [...toy(26, 31), ...SPARKS(27, 30)], ms: 80 },
      { gear: [0, -3], vfx: toy(26, 31), ms: 120 },
      { gear: [1, 2], lean: 1, vfx: [...toy(26, 31), ...SPARKS(27, 30), ...spring(30, 28)], ms: 80 },
      { gear: [0, -3], vfx: toy(26, 31), ms: 120 },
      { gear: [1, 2], lean: 1, vfx: [...toy(26, 31), ["burst", 27, 30, 4, GOLD], ["ring", 28, 34, 5, 1, GOLD2, true]], glow: 1, ms: 120 },
      { vfx: toy(32, 31, 1), fx: [["note", 34, 22]], ms: 220 },
      { vfx: toy(40, 31), fx: [["note", 42, 22]], ms: 220 },
      { vfx: toy(48, 31, 1), ms: 400 },
    ];
    RUN[NAME] = { back: BACK, front: FRONT, top: 26, dust: [8, 18], extra: { gear: [0, -1] } };
    // Done: he flips the hammer, catches it, and a shower of tinsel falls.
    DONE[NAME] = [
      { gear: [0, -4], ms: 140 }, { gear: [0, -8], dy: -2, vfx: tinsel(10, -6), ms: 140 },
      { gear: [0, -4], dy: -1, vfx: tinsel(8, -2), fx: [["star", tx - 6, ty + 4]], glow: 1, ms: 140 },
      { vfx: [...tinsel(6, 4), ...tinsel(18, 2)], fx: [["star", tx - 6, ty + 4], ["star", tx + 10, ty + 3]], glow: 1, ms: 300 },
      { blink: 1, ms: 120 }, { ms: 700 },
    ];
    SLEEP[NAME] = [
      { head: [0, 2], band: 1, blink: 1, gear: [0, 2], fx: Z(tx, ty), ms: 1300 },
      { head: [0, 2], blink: 1, gear: [0, 2], fx: ZZ(tx, ty), vfx: snow(1), ms: 1300 },
    ];
    APPROVAL[NAME] = [
      { gear: [0, -2], fx: [B(tx, ty)], ms: 300 }, { fx: [B(tx, ty)], glow: 1, ms: 500 },
      { gear: [0, -1], fx: [B(tx, ty)], ms: 200 }, { blink: 1, fx: [B(tx, ty)], ms: 120 },
    ];
    // Search: he rummages the workbench, springs and screws flying over his shoulder.
    SEARCH[NAME] = [
      { head: [1, 1], lean: 1, gear: [1, 1], ms: 240 },
      { head: [1, 1], lean: 1, vfx: spring(2, 6), ms: 200 },
      { head: [-1, 1], vfx: [["dots", "#b4bccb", 0, 2, 3, 0]], ms: 220 },
      { head: [1, 0], fx: [B(tx, ty)], ms: 300 },
    ];
    // Fail: the toy springs apart in his face; he sits down hard, a spring on his head.
    FAIL[NAME] = [
      { gear: [1, 2], lean: 1, vfx: [...toy(26, 31), ...SPARKS(27, 30)], ms: 120 },
      { dy: -2, vfx: [["burst", 26, 28, 4, "#b4bccb"], ...spring(22, 20), ...spring(28, 18)], fx: [B(tx, ty)], ms: 140 },
      { sink: { by: 4 }, vfx: [...spring(14, -4), ["dots", RED, 26, 34, 28, 33], ["dots", "#2e5aa8", 30, 34]], ms: 200 },
      ...DOWN(tx, ty + 4, { sink: { by: 4 }, head: [0, 1], vfx: [...spring(14, -2), ["dots", RED, 26, 34, 28, 33], ["dots", "#2e5aa8", 30, 34]] }),
    ];
    HELLO[NAME] = [
      { gear: [0, -3], ms: 160 }, { gear: [0, -4], fx: [["heart", tx + 9, ty + 2]], ms: 200 }, { gear: [0, -3], ms: 160 },
      { gear: [0, -4], fx: [["heart", tx + 9, ty + 1]], ms: 200 }, { blink: 1, ms: 120 }, { ms: 400 },
    ];

    UNIQUE[NAME] = {
      // Think: the hammer's handle tapped on his chin.
      think: one([0, 1, 2, 3].map((k) => ({ head: [0, 1], gear: [-1, -(k % 2) - 2], fx: [["dot", tx + 5, ty + 4], ["dot", tx + 7, ty + 3], ["dot", tx + 9, ty + 2]].slice(0, k), ms: 380 }))),
      // Read: the blueprint, turned this way and that.
      read: one([
        { head: [0, 1], vfx: pic(20, 20, ["bbbbbb", "bwbbwb", "bwwwwb", "bbbbbb"], { b: "#2e5aa8", w: SNOW }), ms: 600 },
        { head: [1, 1], vfx: pic(21, 20, ["bbbbbb", "bwbbwb", "bwwwwb", "bbbbbb"], { b: "#2e5aa8", w: SNOW }), ms: 500 },
        { head: [1, 1], blink: 1, vfx: pic(21, 20, ["bbbbbb", "bwbbwb", "bwwwwb", "bbbbbb"], { b: "#2e5aa8", w: SNOW }), ms: 110 },
      ]),
      question: one([{ head: [1, 0], gear: [0, -2], fx: [["ask", tx, ty, GREEN]], ms: 700 }, { head: [-1, 0], fx: [["ask", tx, ty, GREEN]], ms: 500 }, { blink: 1, fx: [["ask", tx, ty, GREEN]], ms: 120 }]),
      // Listen: his ear to the toy's ticking.
      listen: one([0, 1, 2].map((k) => ({ head: [1, 2], lean: 1, vfx: [...toy(24, 31), ["arc", 26, 28, 2 + k, -150, -30, GOLD, 1]], ms: 320 }))),
      speak: one([{ gear: [0, -2], fx: [["talk", tx + 9, ty + 3, GREEN]], ms: 160 }, { fx: [["talk", tx + 9, ty + 3, GREEN]], ms: 140 }, { gear: [0, -2], ms: 160 }, { blink: 1, ms: 110 }]),
      // Swallow: a candy cane, crunched.
      swallow: one([{ vfx: cane(21, 9), ms: 260 }, { head: [1, 0], vfx: cane(21, 10), ms: 160 }, { head: [0, -1], ms: 200 }, { band: 1, ms: 160 }, { blink: 1, ms: 120 }, { ms: 400 }], false),
      // Preen: he fixes the bell on his cap, ringing it once.
      preen: one([{ head: [-1, 0], ms: 240 }, { head: [-1, 0], vfx: bell(0, -5, 1), ms: 160 }, { head: [-1, 0], vfx: bell(0, -5, 2), ms: 160 }, { blink: 1, ms: 120 }, { ms: 400 }], false),
      startle: one([{ dy: -4, gear: [0, -4], fx: [B(tx, ty)], ms: 120 }, { dy: -2, fx: [B(tx, ty)], ms: 120 }, { fx: [B(tx, ty)], ms: 400 }, { blink: 1, ms: 120 }, { ms: 400 }], false),
      sun: one([{ head: [0, -1], lean: -1, blink: 1, fx: [["star", tx - 8, ty - 2]], ms: 800 }, { head: [0, -1], lean: -1, blink: 1, band: 1, fx: [["spark", tx - 8, ty - 2]], ms: 800 }]),
      threat: one([{ lean: 1, gear: [0, -4], glow: 1, fx: [["vein", tx + 8, ty + 1]], ms: 400 }, { lean: 1, gear: [0, -5], dx: 1, glow: 1, fx: [["vein", tx + 8, ty + 1]], ms: 140 }, { lean: 1, gear: [0, -4], ms: 400 }]),
      gape: one([{ head: [0, -1], lean: -1, ms: 500 }, { head: [0, -1], lean: -1, vfx: snow(0), ms: 400 }, { head: [0, -1], blink: 1, ms: 120 }]),
      // Fly: a quick, springy hop, the hammer thrown up over his head for the lift.
      fly: leap(BACK, FRONT, { crouch: { gear: [0, 1] }, spring: { gear: [0, -3] }, top: { gear: [0, -5], vfx: tinsel(6, -2) }, land: { gear: [1, 1], vfx: SPARKS(22, 32) } }),
      // Edit: tap, tap, tap on the bench, sparks each time.
      edit: one([{ gear: [0, -3], ms: 140 }, { gear: [1, 1], vfx: SPARKS(25, 22), ms: 80 }, { gear: [0, -2], ms: 120 }, { gear: [1, 1], vfx: SPARKS(25, 22), ms: 80 }, { ms: 260 }]),
      // Plan: the blueprint pinned up, the hammer pointing at each part.
      plan: one([0, 1, 2].map((k) => ({ head: [1, 0], gear: [k, -2 - k], vfx: [...pic(22, 4, ["bbbbbbb", "bwbbbwb", "bwwwwwb", "bbbwbbb", "bbbbbbb"], { b: "#2e5aa8", w: SNOW }), ["dots", RED, 23 + k * 2, 6]], ms: 420 }))),
      // Subagent: a wind-up robin he set going, hopping off.
      subagent: one([0, 1, 2].map((k) => ({ head: [1, 1], vfx: [...pic(24 + k * 3, 30 - (k % 2), [".rr.", "rrRb", ".kk."], { r: "#8a5a32", R: RED, b: GOLD, k: "#5a6070" })], ms: 260 }))),
      // Web: his antenna-hat, a little sparkle at its tip.
      web: one([{ head: [0, -1], vfx: [["arc", 2, -4, 3, -150, -30, GOLD, 1]], ms: 360 }, { head: [0, -1], vfx: [["arc", 2, -4, 5, -150, -30, GOLD, 1]], ms: 360 }, { head: [0, -1], blink: 1, ms: 120 }]),
      dance: one([0, 1, 2, 3].map((k) => ({ dx: k < 2 ? 1 : -1, dy: -(k % 2), legs: [{ ...(k % 2 ? BACK : FRONT), dy: -2 }], gear: [0, -2 * (k % 2)], fx: [["note", k < 2 ? 0 : 24, -3]], ms: 180 }))),
      heavy: one([{ band: 1, sink: { by: 1 }, gear: [0, 2], ms: 500 }, { band: 1, sink: { by: 1 }, gear: [0, 2], blink: 1, ms: 120 }]),
      stumble: one([{ lean: 1, dx: 1, ms: 150 }, { lean: 1, dx: 2, vfx: [["puff", 18, 34, 1], ...spring(20, 30)], ms: 160 }, { dx: 1, ms: 180 }, { ms: 300 }], false),
      yawn: one([{ head: [0, -1], ms: 400 }, { head: [0, -2], gear: [0, 2], ms: 600 }, { head: [0, 2], band: 1, blink: 1, gear: [0, 2], ms: 700 }], false),
      stopped: one([{ gear: [0, -3], ms: 300 }, { gear: [0, -3], blink: 1, ms: 120 }, { ms: 600 }], false),
      // Waiting: the hammer drummed on his palm, a foot tapping.
      waiting: one([{ gear: [0, -1], legs: [{ ...FRONT, dy: -1 }], ms: 200 }, { ms: 200 }, { gear: [0, -1], ms: 200 }, { ms: 300 }]),
      celebrate: one([{ dy: -3, gear: [0, -5], vfx: tinsel(6, -4), glow: 1, ms: 200 }, { dy: -1, vfx: [...tinsel(8, 2), ...tinsel(20, 0)], fx: [["star", 4, -6]], ms: 200 }, { ms: 600 }], false),
      cops: one([{ gear: [0, -3], vfx: [["burst", 24, 12, 2, RED]], ms: 150 }, { gear: [1, 1], vfx: [["burst", 24, 12, 2, GREEN]], ms: 150 }]),
      hurry: one([{ dx: 1, lean: 1, legs: [{ ...FRONT, dy: -2 }], ms: 110 }, { lean: 1, legs: [{ ...BACK, dy: -2 }], vfx: [["puff", 8, 34, 1]], ms: 110 }]),
    };
    // His crew: wind-up toy soldiers, marching.
    const soldier = (x, f) => pic(x, 26, ["..k..", ".rrr.", ".rwr.", ".bbb.", f ? ".b.b." : "..bb."], { k: "#2a2422", r: RED, w: GOLD, b: "#2e5aa8" });
    breathe(UNIQUE[NAME]);
    for (const T of [APPROVAL, SEARCH, HELLO, SLEEP]) T[NAME] = alive(T[NAME]);
    const crew = (n) => ({ loop: true, cw: AW, frames: [0, 1].map((f) => ({ vfx: [...soldier(32 + f, f), ...(n >= 2 ? soldier(40 + f, 1 - f) : []), ...(n === 3 ? soldier(48 + f, f) : [])], ms: 240 })) });
    Object.assign(UNIQUE[NAME], { crew1: crew(1), crew2: crew(2), crew3: crew(3) });
  }

  // ── The Frost Caroler: calm, patient, his voice clear in the cold. The lantern is his light and his
  // baton; notes rise from him and snow answers.
  {
    const NAME = "Frost Caroler";
    const tx = 15, ty = -1;
    const NOTE = (x, y) => ["note", x, y, GOLD];
    const LIFT = (n) => ({ gear: [0, -n] });
    const BACK = { rows: [31, 35], cols: [5, 10] }, FRONT = { rows: [31, 35], cols: [11, 17] };
    const WING = (dy) => ({ moves: [{ rows: [12, 32], cols: [0, 6], dy }] });
    const book = (x, y) => pic(x, y, ["rrrrrrr", "rpppppr", "rpkpkpr", "rppppr.".replace(".", "r"), "rpkkpkr", "rrrrrrr"], { r: "#2a6a3a", p: "#f4ecd4", k: "#6a5a4a" });

    // Signature: the lantern raised, a long note, and the light swells into a ring that sends the snow
    // spinning out across the tile.
    ACTIONS[NAME] = [
      { ...LIFT(2), head: [0, -1], ms: 200 },
      { ...LIFT(4), head: [0, -1], fx: [NOTE(tx + 8, ty + 2)], glow: 1, ms: 220 },
      { ...LIFT(5), head: [0, -1], fx: [NOTE(tx + 10, ty), NOTE(tx + 14, ty + 3)], vfx: [["ring", 27, 15, 6, 4, GOLD, true]], glow: 1, ms: 200 },
      { ...LIFT(5), head: [0, -1], fx: [NOTE(tx + 16, ty - 2), NOTE(tx + 22, ty + 2)], vfx: [["ring", 27, 15, 12, 8, GOLD, true], ...flake(36, 8), ...flake(30, 24)], glow: 1, ms: 200 },
      { ...LIFT(4), fx: [NOTE(tx + 28, ty)], vfx: [["ring", 27, 15, 18, 11, "#ffe8b0", true], ...flake(44, 4), ...flake(40, 22), ...flake(50, 14)], glow: 1, ms: 220 },
      { ...LIFT(2), vfx: [...flake(54, 2), ...flake(50, 24), ...flake(58, 14)], ms: 300 },
      { ms: 500 },
    ];
    RUN[NAME] = { back: BACK, front: FRONT, top: 22, dust: [5, 16], extra: { gear: [0, -1] } };
    DONE[NAME] = [
      { ...LIFT(3), glow: 1, fx: [NOTE(tx + 8, ty + 2)], ms: 200 },
      { ...LIFT(5), dy: -1, glow: 1, fx: [NOTE(tx + 6, ty), NOTE(tx + 12, ty + 2)], vfx: [["burst", 27, 12, 4, GOLD]], ms: 200 },
      { ...LIFT(3), glow: 1, fx: [["star", tx - 6, ty + 2], ["star", tx + 12, ty]], vfx: snow(0), ms: 300 },
      { blink: 1, ms: 120 }, { ms: 800 },
    ];
    // Sleep: the lantern turned low, his beard on his scarf.
    SLEEP[NAME] = [
      { head: [0, 2], band: 1, blink: 1, recolor: { Y: "#d09040", y: "#8a5a26" }, fx: Z(tx, ty), vfx: snow(0), ms: 1500 },
      { head: [0, 2], blink: 1, recolor: { Y: "#d09040", y: "#8a5a26" }, fx: ZZ(tx, ty), vfx: snow(2), ms: 1500 },
    ];
    APPROVAL[NAME] = [
      { ...LIFT(3), fx: [B(tx, ty)], glow: 1, ms: 600 }, { ...LIFT(3), blink: 1, fx: [B(tx, ty)], glow: 1, ms: 120 },
      { ...LIFT(2), fx: [B(tx, ty)], ms: 400 },
    ];
    // Search: the lantern held out, swept over the snow.
    SEARCH[NAME] = [
      { gear: [2, -2], lean: 1, head: [1, 1], vfx: [["arc", 30, 22, 4, -60, 60, GOLD, 1]], glow: 1, ms: 500 },
      { gear: [0, 0], head: [0, 1], ms: 300 },
      { gear: [2, -1], lean: 1, head: [1, 0], vfx: [["arc", 30, 22, 6, -60, 60, GOLD, 1]], glow: 1, ms: 500 },
      { head: [1, 0], blink: 1, ms: 120 },
    ];
    // Fail: a wrong note, a crack; the lantern gutters out and he hunches in the cold.
    FAIL[NAME] = [
      { ...LIFT(3), fx: [NOTE(tx + 8, ty + 2)], ms: 220 },
      { ...LIFT(3), fx: [["vein", tx + 8, ty]], vfx: [["burst", 26, 20, 2, "#8a8280"]], ms: 140 },
      { recolor: { Y: "#3a3238", y: "#262830" }, band: 1, vfx: [["puff", 27, 18, 1]], ms: 300 },
      ...DOWN(tx, ty + 1, { recolor: { Y: "#3a3238", y: "#262830" }, band: 1, head: [0, 1], vfx: snow(1) }),
    ];
    // Hello: a bow, the wing swept wide, a short bright note.
    HELLO[NAME] = [
      { head: [1, 2], ...WING(-2), ms: 260 }, { head: [1, 2], ...WING(-3), ms: 200 },
      { fx: [NOTE(tx + 9, ty + 2), ["heart", tx + 4, ty]], ms: 300 }, { blink: 1, ms: 120 }, { ms: 500 },
    ];

    UNIQUE[NAME] = {
      // Think: a hum, the next line of the song.
      think: one([0, 1, 2, 3].map((k) => ({ head: [0, 1], fx: [["dot", tx + 5, ty + 4], ["dot", tx + 7, ty + 3], ["dot", tx + 9, ty + 2]].slice(0, k), ms: k ? 420 : 700 }))),
      // Read: the hymn book, open in his wing.
      read: one([0, 1, 2].map((k) => ({ head: [0, 1], ...WING(-4), vfx: book(4 + (k === 2 ? 1 : 0), 14), ...(k === 1 ? { blink: 1 } : {}), ms: k === 1 ? 110 : 600 }))),
      question: one([{ head: [1, 0], fx: [["ask", tx, ty, GOLD]], ms: 800 }, { head: [1, 0], blink: 1, fx: [["ask", tx, ty, GOLD]], ms: 120 }, { head: [-1, 0], ms: 400 }]),
      // Listen: the far choir, its notes drifting in.
      listen: one([0, 1, 2].map((k) => ({ head: [1, 0], fx: [NOTE(28 - k * 3, ty + 2 + k)], ms: 380 }))),
      // Speak: he sings, note after note.
      speak: one([{ head: [0, -1], fx: [NOTE(tx + 8, ty + 2)], ms: 220 }, { head: [0, -1], band: 1, fx: [NOTE(tx + 10, ty)], ms: 180 }, { fx: [NOTE(tx + 12, ty - 2)], ms: 220 }, { blink: 1, ms: 110 }]),
      // Swallow: a sip of warm cocoa, steam rising.
      swallow: one([
        { ...WING(-5), vfx: [...pic(19, 8, ["w.w", "rrr", "rrr"], { w: SNOW2, r: RED2 })], ms: 300 },
        { head: [0, -1], ...WING(-5), vfx: pic(19, 7, ["rrr", "rrr"], { r: RED2 }), ms: 300 }, { band: 1, ms: 200 }, { blink: 1, ms: 120 }, { ms: 400 },
      ], false),
      // Preen: he straightens his scarf and fluffs his earmuffs.
      preen: one([{ head: [-1, 1], ...WING(-3), ms: 260 }, { head: [-1, 1], ...WING(-2), vfx: [["dots", SNOW, 8, 8, 10, 6]], ms: 200 }, { head: [0, 0], blink: 1, ms: 120 }, { ms: 400 }], false),
      startle: one([{ dy: -3, ...LIFT(3), fx: [B(tx, ty)], glow: 1, ms: 120 }, { dy: -1, fx: [B(tx, ty)], ms: 140 }, { fx: [B(tx, ty)], ms: 400 }, { blink: 1, ms: 120 }, { ms: 400 }], false),
      sun: one([{ head: [0, -1], lean: -1, blink: 1, ...WING(-2), fx: [["star", 2, -6]], ms: 900 }, { head: [0, -1], lean: -1, blink: 1, band: 1, fx: [["spark", 2, -6]], ms: 900 }]),
      // Threat: the lantern blazes, his eye ring flares red (bearded vultures do).
      threat: one([{ lean: 1, ...LIFT(4), glow: 1, recolor: { e: "#ff2a1a" }, fx: [["vein", tx + 8, ty + 1]], ms: 500 }, { lean: 1, ...LIFT(5), dx: 1, glow: 1, recolor: { e: "#ff2a1a" }, ms: 160 }]),
      gape: one([{ head: [0, -1], lean: -1, ms: 500 }, { head: [0, -1], lean: -1, vfx: snow(1), ms: 400 }, { head: [0, -1], blink: 1, ms: 120 }]),
      // Fly: the one real bird of the three: the wing opens on the crouch and beats down on the spring.
      fly: leap(BACK, FRONT, { crouch: WING(-5), spring: { ...WING(2), vfx: [["puff", 3, 30, 1]] }, top: { ...WING(-6), ...LIFT(2), glow: 1 }, land: WING(-3) }),
      // Edit: he trims the wick, the flame steadying.
      edit: one([{ ...LIFT(1), head: [1, 1], ms: 300 }, { ...LIFT(1), head: [1, 1], vfx: [["dots", GOLD, 27, 18]], glow: 1, ms: 200 }, { ...LIFT(1), head: [1, 1], ms: 300 }]),
      // Plan: the score, every note in its place.
      plan: one([0, 1, 2].map((k) => ({ head: [-1, 1], ...WING(-4), vfx: [...book(3, 13), ["dots", RED, 4 + k, 15]], ms: 420 }))),
      // Subagent: a robin joins the song and flies off ahead.
      subagent: one([0, 1, 2].map((k) => ({ head: [1, 0], vfx: pic(24 + k * 3, 4 - k, k % 2 ? ["b.b", ".r."] : [".bb", "brr"], { b: "#6a4a32", r: RED }), fx: [NOTE(tx + 8, ty + 2)], ms: 300 }))),
      // Web: he lifts the lantern to read the stars.
      web: one([{ ...LIFT(5), head: [0, -1], fx: [["star", 26, -6]], glow: 1, ms: 500 }, { ...LIFT(5), head: [0, -1], fx: [["spark", 20, -6]], glow: 1, ms: 400 }, { ...LIFT(5), blink: 1, ms: 120 }]),
      // Dance: a slow sway, lantern swinging, notes either side.
      dance: one([0, 1, 2, 3].map((k) => ({ dx: k < 2 ? 1 : -1, gear: [k < 2 ? 1 : -1, -1], legs: [{ ...(k % 2 ? BACK : FRONT), dy: -1 }], fx: [NOTE(k < 2 ? 0 : 26, -3)], ms: 260 }))),
      heavy: one([{ band: 1, sink: { by: 1 }, ms: 500 }, { band: 1, sink: { by: 1 }, blink: 1, ms: 120 }]),
      stumble: one([{ lean: 1, dx: 1, ...WING(-2), ms: 160 }, { lean: 1, dx: 2, gear: [1, 1], vfx: [["puff", 14, 34, 1]], ms: 160 }, { dx: 1, ms: 200 }, { ms: 300 }], false),
      yawn: one([{ head: [0, -1], ms: 500 }, { head: [0, -2], ...WING(-3), ms: 700 }, { head: [0, 2], band: 1, blink: 1, ms: 800 }], false),
      stopped: one([{ ...LIFT(2), ms: 300 }, { ...LIFT(2), blink: 1, ms: 120 }, { ms: 600 }], false),
      // Waiting: he stamps against the cold, his breath a little cloud.
      waiting: one([{ legs: [{ ...FRONT, dy: -1 }], vfx: [["puff", 23, 6, 1]], ms: 300 }, { ms: 300 }, { legs: [{ ...BACK, dy: -1 }], ms: 300 }, { ms: 300 }]),
      celebrate: one([{ dy: -2, ...LIFT(5), glow: 1, fx: [NOTE(4, -4), NOTE(26, -4)], ms: 220 }, { ...LIFT(4), vfx: [...flake(4, 4), ...flake(28, 2)], fx: [["star", 14, -6]], glow: 1, ms: 220 }, { ms: 600 }], false),
      cops: one([{ ...LIFT(3), recolor: { Y: "#ff6a5a" }, glow: 1, ms: 160 }, { ...LIFT(3), recolor: { Y: "#8ab4ff" }, ms: 160 }]),
      hurry: one([{ dx: 1, lean: 1, legs: [{ ...FRONT, dy: -2 }], ms: 130 }, { lean: 1, legs: [{ ...BACK, dy: -2 }], vfx: [["puff", 6, 34, 1]], ms: 130 }]),
    };
    // His crew: a little choir of snowmen, each with a scarf.
    const snowman = (x, f) => pic(x, 25 + f, [".s.", "sks", ".r.", "sss", "sss"], { s: SNOW, k: INK, r: RED });
    breathe(UNIQUE[NAME]);
    for (const T of [APPROVAL, SEARCH, HELLO, SLEEP]) T[NAME] = alive(T[NAME]);
    const crew = (n) => ({ loop: true, cw: AW, frames: [0, 1].map((f) => ({ vfx: [...snowman(32, f), ...(n >= 2 ? snowman(40, 1 - f) : []), ...(n === 3 ? snowman(48, f) : [])], fx: [["note", 36 + 8 * f, 18]], ms: 320 })) });
    Object.assign(UNIQUE[NAME], { crew1: crew(1), crew2: crew(2), crew3: crew(3) });
  }

  // The flock birds they turn into, and their small heads for lists.
  BIRDS["Yule Courier"] = {
    id: "papa", edge: ["#7a1622"], essence: [RED, "#f6f2ec"], trail: [RED, "#f6f2ec"],
    // The king vulture in his coat's colours: the white wings take the red, the tips stay snow.
    colours: () => ({ b: RED, i: "#f6f2ec", B: "#7a1622" }),
    marks: () => {},
    aura: (nx, ny, w, f) => [["dots", SNOW, ...scatter(nx, ny + 3, w / 2, 7, 6, f % 4)]],
  };
  HEADS["Yule Courier"] = { rows: ["..rRRw...", ".rRRRRw..", "..WWWWW..", "..jhhkeBb", "..jJhhBbb", "...WWW..."],
    pal: { r: "#b82a2e", R: RED, w: "#c8ccd8", W: "#f6f2ec", j: "#a8406a", J: "#6a2a52", h: "#e8782e", k: INK, e: "#f4f0e0", B: "#1e1a1e", b: "#e8542e" } };

  BIRDS["Tinsel Tinker"] = {
    id: "neophron", edge: [GREEN2], essence: [GREEN, GOLD], trail: [GREEN, RED, GOLD],
    colours: () => ({ s: "#2e9a4e" }),
    marks: () => {},
    aura: (nx, ny, w, f) => [["dots", f % 2 ? GOLD : RED, ...scatter(nx, ny + 2, w / 2, 6, 5, f % 4)]],
  };
  HEADS["Tinsel Tinker"] = { rows: ["....VVy..", "...VVv...", "..RRRRR..", "..PFFkeBb", "..PpFFfbb", "...pp...."],
    pal: { V: GREEN, v: "#2e9a4e", y: GOLD, R: RED, P: "#f4f0e6", p: "#cfc8b8", F: "#f6d04a", f: "#d8a62e", k: INK, e: "#c86a2a", B: "#2a2422", b: "#e8c070" } };

  BIRDS["Frost Caroler"] = {
    id: "gypaetus", edge: ["#3a3e4a"], essence: ["#ffd27a", "#f4ead2"], trail: ["#d63a36", "#f4ead2"],
    colours: () => ({}),
    marks: () => {},
    aura: (nx, ny, w, f) => [["dots", "#ffd27a", ...scatter(nx, ny + 2, w / 2, 6, 4, f % 4)], ["dots", SNOW, ...scatter(nx, ny + 4, w / 2 + 2, 8, 5, 9 + (f % 4))]],
  };
  HEADS["Frost Caroler"] = { rows: ["..mMm....", "..OOOOO..", ".oOODkeBb", ".aoODDBbb", "..RCRCR..", "..rRrRr.."],
    pal: { m: "#a82630", M: "#f4f0e6", O: "#f0a860", o: "#d07a3a", a: "#a85a2a", D: "#1e1a1e", k: INK, e: RED, B: "#5a5250", b: "#8a8280", R: "#d63a36", r: "#8a2028", C: "#f4ead2" } };
}
