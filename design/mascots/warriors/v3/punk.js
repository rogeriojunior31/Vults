// Era IV. The Riot Grenadier's own clips. Who he is, in every clip: loud, quick and never still (every
// move goes big and fast, then a beat of nothing); the mohawk is his voice (it stands and burns hot when
// he is fired up, lags behind every jump, wilts when he is tired or beaten); the grenades on his belt
// are his punctuation; the pink gum never leaves his beak. The drum launcher at his hip comes up only
// to be used (action, idle, search, plan, stumble, run, fly); every other clip has it slung on his back
// ("bare", guns.js), and the clips that speak to you turn him three-quarters to you ("front"). His crew
// are the city's strays, a punk gang that works for gum: Spike, a rat on a skateboard who runs the
// grenades; Roach, a cockroach who paints them pink; Bandit, a raccoon who digs the trash for parts.
{
  const NAME = "Riot Grenadier";
  const { BRASS, FLASH, WHITE, SMOKE, SMOKE2, EMBER, RED, INK, P, flash, shell, smoke, bang } = GK;
  const NADE = "#425a2e", NADE2 = "#7a9a50", PINK = "#ff7ab8", PINK2 = "#ffb0d4", SPRAY = "#3ad0e8", SKIN = "#8a5a34";
  // The drum launcher at his hip (barrel, muzzle, drum, stock): the page checks it is the same in every frame.
  WEAPONS[NAME] = { name: "drum launcher", chars: "mNDO", cols: [7, 29], pivot: [9, 17], angle: -90 };
  const CAN = "#b8c0d0", HAIR = { R: "#ff6a4a" }, HOT = { R: "#ffb04a" }, COP = "#3a6aff";

  // 3 x 3 with a lit face and a 2 px lever: a 2 x 2 grenade was lost in flight at 1x.
  const nade = (x, y) => [["dots", NADE, x, y + 1, x + 2, y, x + 1, y + 2, x + 2, y + 1, x + 2, y + 2, x, y + 2], ["dots", NADE2, x, y, x + 1, y, x + 1, y + 1], ["dots", BRASS, x + 1, y - 1, x + 2, y - 1]];
  const OFF = { drop: { chars: "g", rows: [21, 21], cols: [17, 17], to: "L" } };
  // His arms in the leather sleeves (a step lighter than the jacket, 3 px), bare-knuckle fists; `up`
  // shows the palm. A drawn arm takes the drawn one's place.
  const arm = (sx, sy, cols) => (x, y, up) => ({ drop: { chars: "aH", rows: [13, 19], cols }, draw: [["sleeve", sx, sy, x, y, "jacketS", null, 1], ["glove", x, y, "walnut", up]] });
  const LH = arm(7, 12, [5, 6]), RH = arm(19, 12, [20, 21]);
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const RESTL = [6, 19], RESTR = [20, 19];
  const TAP = { rows: [24, 35], cols: [13, 18], dy: -2 };
  // Index and little finger up over a fist at (x, y).
  const horns = (x, y) => ["dots", SKIN, x, y - 2, x, y - 3, x + 2, y - 2, x + 2, y - 3];
  const HAWK = (dy, dx = 0) => ({ moves: [{ chars: "R", rows: [0, 2], cols: [9, 19], dx, dy }] });
  const spikes = (c) => ["dots", c, 10, -1, 12, -1, 14, -1, 16, -1, 18, -1, 12, -2, 16, -2];

  // A key pose: { view, lh, rh: [x, y, up], ...any frame field }; `go` makes the in-betweens. His are
  // quick: two or three in-betweens at most, then a hard hold.
  const F = ({ view, lh, rh, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, rest);
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    if (typeof p === "number" || typeof q === "number") return Math.round((p ?? 0) + ((q ?? 0) - (p ?? 0)) * t);
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const go = (a, b, n, ms = 50) => Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / (n + 1);
    return F({ view: a.view, lh: a.lh || b.lh ? mix(a.lh, b.lh, t, RESTL) : undefined, rh: a.rh || b.rh ? mix(a.rh, b.rh, t, RESTR) : undefined,
      head: mix(a.head, b.head, t, [0, 0]), vfx: a.vfx && b.vfx ? a.vfx : undefined, ms });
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

  // Idle: quick, then still. A bubble of gum blown and popped, then his free hand pops a grenade off
  // the belt, flips it high and catches it without looking, and puts it back.
  const OFF8 = { drop: { chars: "g", rows: [21, 21], cols: [8, 8], to: "L" } };
  const bub = (r) => r ? [["ring", 25 + r, 7, r, r, PINK, false]] : [["dots", PINK, 26, 5, 29, 6, 28, 9, 25, 8]];
  IDLE[NAME] = idleOf([
    { ms: 300 },
    { vfx: bub(1), ms: 200 }, { vfx: bub(2), ms: 220 }, { head: [0, -1], vfx: bub(3), ms: 260 },
    { ...HAWK(-1), vfx: bub(0), ms: 90 }, { blink: 1, ms: 160 }, { ms: 260 },
    P(LH(7, 19), { ms: 120 }),
    P(LH(8, 21), OFF8, { ms: 120 }),
    P(LH(4, 11), OFF8, { vfx: nade(3, 7), ms: 90 }),
    P(LH(4, 11), OFF8, { vfx: nade(4, 1), ms: 90 }),
    P(LH(4, 11), OFF8, { vfx: nade(4, -4), ...HAWK(-1), ms: 140 }),
    P(LH(4, 11), OFF8, { vfx: nade(4, -2), blink: 1, ms: 120 }),
    P(LH(4, 11), OFF8, { vfx: nade(3, 4), ms: 90 }),
    P(LH(4, 12), OFF8, { vfx: nade(3, 8), fx: [["spark", 1, 6, WHITE]], ms: 120 }),
    P(LH(8, 20), OFF8, { ms: 120 }),
    P(LH(7, 19), { ms: 140 }),
    { ms: 500 },
  ]);

  // Running: one fist up in the air the whole way.
  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 11] }, front: { rows: [27, 35], cols: [13, 18] }, top: 20, dust: [7, 17], extra: LH(6, 4) };

  // Done: gun slung, both fists up with the horns, a headbang, the mohawk burning.
  DONE[NAME] = keys(false, [
    { view: BARE, lh: [6, 8], rh: [21, 8], ms: 120 },
    { view: BARE, lh: [5, 4], rh: [22, 4], head: [0, 1], vfx: [horns(5, 4), horns(22, 4)], in: 1, ms: 140 },
    { view: BARE, lh: [5, 4], rh: [22, 4], recolor: HAIR, vfx: [horns(5, 4), horns(22, 4)], fx: [["note", 25, -6, RED]], ms: 140 },
    { view: BARE, lh: [5, 4], rh: [22, 4], head: [0, 1], vfx: [horns(5, 4), horns(22, 4)], ms: 140 },
    { view: BARE, lh: [5, 4], rh: [22, 4], recolor: HOT, vfx: [horns(5, 4), horns(22, 4), spikes(EMBER)], fx: [["note", 26, -8, RED]], ms: 320 },
    { view: BARE, blink: 1, in: 1, ms: 120 }, { view: BARE, ms: 400 },
  ]).frames;

  // Sleep: gun slung, arms folded, the mohawk wilting to one side, snoring through the gum.
  const FOLD = { lh: [17, 17], rh: [10, 17] };
  SLEEP[NAME] = [
    F({ view: BARE, ...FOLD, ...HAWK(1, -1), band: 1, blink: 1, fx: [["zs", 23, -4]], ms: 1400 }),
    F({ view: BARE, ...FOLD, ...HAWK(2, -1), band: 1, blink: 1, fx: [["zs", 23, -4], ["z", 26, -9]], vfx: [["dots", PINK, 24, 7]], ms: 1400 }),
    F({ view: BARE, ...FOLD, ...HAWK(1, -1), blink: 1, ms: 700 }),
  ];

  // Approval: turned to you, every spike of the mohawk stands straight up and turns hot.
  APPROVAL[NAME] = [
    F({ view: FRONT, recolor: HAIR, vfx: [spikes(RED)], ms: 160 }),
    F({ view: FRONT, recolor: HOT, vfx: [spikes(EMBER), bang(24, -7, FLASH)], lamp: { x: 14, y: 0, r: 8, c: "#ff8a3a" }, ms: 300 }),
    F({ view: FRONT, recolor: HAIR, vfx: [spikes(RED), bang(24, -7, EMBER)], ms: 300 }),
    F({ view: FRONT, recolor: HAIR, blink: 1, vfx: [spikes(RED), bang(24, -7, FLASH)], ms: 160 }),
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

  // Fail: a dud. He lobs a grenade by hand, it lands, fizzes, and does nothing at all.
  FAIL[NAME] = [
    F({ view: BARE, rh: [21, 12], ...OFF, vfx: nade(21, 9), ms: 160 }),
    F({ view: BARE, rh: [24, 8], ...OFF, vfx: nade(27, 18), ms: 100 }),
    F({ view: BARE, rh: [23, 14], ...OFF, head: [1, 0], vfx: nade(26, 33), ms: 120 }),
    F({ view: BARE, ...OFF, head: [1, 1], vfx: [...nade(26, 33), ["dots", SMOKE, 27, 31, 28, 30]], ms: 300 }),
    F({ view: BARE, ...OFF, head: [1, 1], vfx: [...nade(26, 33), ["dots", SMOKE2, 28, 29, 27, 27]], ms: 400 }),
    F({ view: BARE, ...OFF, ...HAWK(1), head: [1, 2], band: 1, vfx: nade(26, 33), fx: [["ask", 24, -6]], ms: 700 }),
    F({ view: BARE, ...OFF, ...HAWK(1), head: [1, 2], band: 1, blink: 1, vfx: nade(26, 33), ms: 500 }),
  ];

  // Hello: turned to you, a big open-handed wave over the mohawk.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 100 },
    { view: FRONT, rh: [23, 3, 1], in: 1, ms: 140 },
    { view: FRONT, rh: [26, 2, 1], recolor: HAIR, ms: 140 },
    { view: FRONT, rh: [23, 3, 1], ms: 140 },
    { view: FRONT, rh: [26, 2, 1], fx: [["spark", 28, 0, FLASH]], ms: 140 },
    { view: FRONT, blink: 1, in: 1, ms: 140 }, { view: FRONT, ms: 400 },
  ]).frames;

  const bubble = (r, x = 25) => r ? [["ring", x + r, 7, r, r, PINK, false], ...(r > 1 ? [["ring", x + r, 7, r - 1, r - 1, PINK2, false]] : [])] : [];
  const pop = (x = 25) => [["dots", PINK, x + 1, 4, x + 5, 5, x + 6, 9, x + 2, 10, x - 1, 8]];
  const zine = (k) => pix(15, 11, ["rrrrrr", k ? "rwwwwr" : "rwrrwr", "rrrrrr", k ? "wkwkww" : "wwkwkw", "wwwwww", "wkkwkw"], { r: RED, w: "#e2e2e8", k: INK });
  const QM = [[25, -6], [26, -7], [27, -7], [28, -6], [28, -5], [27, -4], [26, -3], [26, -2], [26, 0]];
  const spray = (n) => ["dots", SPRAY, ...QM.slice(0, n).flat()];
  const can = (x, y, c = CAN) => ["dots", c, x, y, x + 1, y, x, y + 1, x + 1, y + 1, x, y + 2, x + 1, y + 2];
  const cone = pix(23, 4, ["...ww", "..wrw", "wwrrw", "..wrw", "...ww"], { w: WHITE, r: RED });
  const cups = ["dots", INK, 11, 3, 12, 3, 11, 4, 12, 4, 11, 5, 12, 5, 18, 3, 19, 3, 18, 4, 19, 4, 18, 5, 19, 5];
  const flame = (x, k) => [["dots", k ? FLASH : EMBER, x, 1], ["dots", WHITE, x, k ? 0 : 1], ["dots", CAN, x, 3, x, 4]];
  const TAG = [[24, 27], [25, 26], [26, 27], [27, 26], [28, 27], [29, 26], [30, 27], [31, 26], [27, 24], [28, 23], [29, 24], [28, 25]];
  const dots = (n) => [["dots", "#c8c8d0", ...[[30, 13], [32, 12], [33, 15], [33, 19], [33, 23], [32, 26], [31, 29]].slice(0, n).flat()]];
  const X = ["dots", RED, 28, 31, 32, 31, 29, 32, 31, 32, 30, 33, 29, 34, 31, 34, 28, 35, 32, 35];
  const siren = (k) => [["dots", k ? RED : COP, 0, 4, 1, 4, 0, 5, 1, 5], ["dots", k ? COP : RED, 28, 4, 29, 4, 28, 5, 29, 5]];
  const fuse = (n) => ["dots", n % 2 ? FLASH : WHITE, 23, 3 - (n % 2), 24 - (n % 2), 2];

  // His crew, the city's strays, each its own body and its own job. One is Spike, a rat on a skateboard:
  // he runs grenades from a crate to the pile at the Grenadier's boots. Two adds Roach, a cockroach who
  // paints each grenade pink, stripe by stripe. Three adds Bandit, a raccoon who dives head first into a
  // trash can and comes up with a part for the next one. The subagent clip is Spike rolling up on his
  // board at a whistle; crew1-3 are the gang at work.
  const RT = { r: "#7a7480", R: "#a8a0ae", k: INK, p: PINK, t: "#d07a9a", b: "#8a3a2a", o: "#c8c8d0" };
  const rat = (x, y, left, load) => {
    const rows = [".....rr...", "..rrrrrrk.", "trrRRRrrrp", "bbbbbbbbb.", ".o.....o.."];
    return [...pix(x, y, left ? rows.map((r) => [...r].reverse().join("")) : rows, RT), ...(load ? nade(left ? x + 5 : x + 2, y - 3) : [])];
  };
  const pile = (n) => [...nade(22, 33), ...(n > 1 ? nade(24, 33) : []), ...(n > 2 ? nade(23, 30) : [])];
  const crate = pix(38, 30, ["N.N..", "wwwww", "wdddw", "wwwww", "wdddw", "w...w"], { w: "#7e4e26", d: "#4a2a12", N: NADE });
  const RC = { h: "#2e1a0e", H: "#6a3418", S: "#b0703a", a: "#9a6a44", l: "#4a2a1a", L: "#1a0e08", w: WHITE };
  const roach = (x, k) => pix(x, 30, [k ? "aa........" : "a.a.......", k ? "..a.HHHHH." : "...aHHHHH.", ".hhHHHLHHH", "hwhHSHLSHH", k ? ".l.l.l.l.." : "l.l.l.l..."], RC);
  const painted = (x, n) => [...nade(x, 28), ...(n ? [["dots", PINK, ...[[x, 29], [x + 1, 30], [x + 2, 29]].slice(0, n).flat()]] : [])];
  const BC = { c: "#6a7486", C: "#909aac", k: INK, g: "#7a7a86", G: "#b8b8c4", t: "#3a3a44", w: WHITE, n: INK };
  const bin = pix(52, 27, ["CCCCCCC", ".cCcCc.", ".cCcCc.", ".cCcCc.", ".cCcCc.", ".cCcCc.", ".cCcCc.", ".cCcCc.", "ccccccc"], BC);
  const bandit = (up) => pix(53, up ? 21 : 22, up
    ? [".g..g.", "gggggg", "gkwwkg", ".gnng.", "..gg..", "..GG.."]
    : ["...tg.", "...gt.", "...tg.", ".ggg..", "gggggg"], BC);
  const crew = (n, f) => {
    const sx = [25, 26, 27, 28, 28, 27, 26, 25][f], left = f >= 4 || f === 0;
    const out = [...pile(3), ...crate, ...rat(sx, 30, left, left)];
    if (n > 1) out.push(...painted(39, f % 4), ...roach(43, f % 2), ["dots", PINK, 42, 29 + (f % 2)]);
    if (n > 2) out.push(...bin, ...bandit(f >= 5), ...(f === 6 ? [can(50, 22)] : f === 7 ? [can(49, 25)] : []));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) =>
    F({ view: BARE, head: f >= 4 ? [1, 1] : [1, 0], blink: f === 3 ? 1 : 0, ...(f === 0 ? { fx: [["spark", 24, 31, FLASH]] } : {}), vfx: crew(n, f), ms: 220 })) });

  UNIQUE[NAME] = {
    // Thinking: a pink bubble of gum grows off the end of his beak and pops.
    think: { loop: true, frames: [
      F({ view: BARE, vfx: bubble(1), ms: 260 }),
      F({ view: BARE, vfx: bubble(2), ms: 280 }),
      F({ view: BARE, head: [0, -1], vfx: bubble(3), ms: 360 }),
      F({ view: BARE, vfx: pop(), fx: [["spark", 27, 6, PINK]], ms: 120 }),
      F({ view: BARE, blink: 1, vfx: [["dots", PINK, 24, 7, 25, 8]], ms: 400 }),
    ] },
    // Reading: a stapled zine with a red cover in both fists, pages flipped fast.
    read: keys(true, [0, 1, 1].map((k, i) => ({ view: BARE, lh: [14, 16], rh: [21, 16], head: [0, 1], blink: i === 2 ? 1 : 0, vfx: zine(k), ms: i === 2 ? 140 : 500 }))),
    // Asking: he sprays a "?" in the air with a can of paint, stroke by stroke.
    question: { loop: true, frames: [
      F({ view: BARE, rh: [22, 3], head: [1, 0], vfx: [can(22, 0), spray(3)], ms: 180 }),
      F({ view: BARE, rh: [23, 2], head: [1, 0], vfx: [can(23, -1), spray(6)], ms: 180 }),
      F({ view: BARE, rh: [22, 4], head: [1, 0], vfx: [can(22, 1), spray(9)], ms: 180 }),
      F({ view: BARE, head: [1, 1], vfx: [spray(9)], ms: 520 }),
      F({ view: BARE, head: [1, 1], blink: 1, vfx: [spray(9)], ms: 160 }),
    ] },
    // Listening: turned to you, headphones on, one hand pressing a cup, the head nodding to the beat.
    listen: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [20, 5], head: [0, k % 2], blink: k === 3 ? 1 : 0, vfx: [cups],
      fx: k === 0 ? [["note", 2, -4, PINK]] : k === 2 ? [["note", 0, -6, SPRAY]] : [], ms: 220 })) },
    // Speaking: turned to you, a megaphone at the beak, every word a blast, the mohawk with it.
    speak: { loop: true, frames: [
      F({ view: FRONT, rh: [22, 8], vfx: cone, fx: [["talk", 28, -6, WHITE]], ms: 160 }),
      F({ view: FRONT, rh: [22, 8], vfx: [...cone, ["arc", 28, 6, 3, -45, 45, WHITE, 1]], ms: 140 }),
      F({ view: FRONT, rh: [22, 8], recolor: HAIR, vfx: [...cone, ["arc", 29, 6, 5, -45, 45, SMOKE, 1]], fx: [["talk", 28, -6, WHITE]], ms: 160 }),
      F({ view: FRONT, rh: [22, 8], blink: 1, vfx: cone, ms: 300 }),
    ] },
    // Dancing: the pogo, both fists up. Straight up and down, the mohawk lagging behind every jump.
    dance: { loop: true, frames: [
      F({ view: BARE, lh: [6, 5], rh: [21, 5], dy: -2, ms: 110 }),
      F({ view: BARE, lh: [6, 4], rh: [21, 4], dy: -4, ...HAWK(1), fx: [["note", 25, -8, RED]], ms: 130 }),
      F({ view: BARE, lh: [6, 5], rh: [21, 5], dy: -2, ...HAWK(-1), ms: 110 }),
      F({ view: BARE, lh: [6, 8], rh: [21, 8], vfx: [["dots", SMOKE2, 6, 35, 18, 35]], band: 1, ms: 160 }),
    ] },
    // Swallowing (a dropped file): a can of soda in one go, crushed on his forehead and thrown away.
    swallow: keys(false, [
      { view: BARE, rh: [22, 9], vfx: [can(23, 6, RED)], ms: 260 },
      { view: BARE, rh: [22, 6], head: [0, -1], vfx: [can(23, 3, RED)], in: 1, ms: 400 },
      { view: BARE, rh: [14, 1], vfx: [can(14, -1, RED)], in: 1, ms: 160 },
      { view: BARE, rh: [14, 2], vfx: [["dots", RED, 14, 0, 15, 0, 14, 1, 15, 1]], fx: [["bang", 6, -6, FLASH]], ms: 200 },
      { view: BARE, rh: [25, 9], vfx: [["dots", RED, 28, 6, 29, 6]], in: 1, ms: 140 },
      { view: BARE, band: 1, fx: [["talk", 24, -6, PINK]], ms: 300 }, { view: BARE, blink: 1, ms: 160 }, { view: BARE, ms: 300 },
    ]),
    // Preening: he runs a hand up each spike of the mohawk, and each one stands sharper after it.
    preen: keys(false, [
      { view: BARE, rh: [10, 0], head: [0, 1], in: 2, ms: 200 },
      { view: BARE, rh: [12, -1], head: [0, 1], vfx: [["dots", RED, 10, -1]], ms: 180 },
      { view: BARE, rh: [15, -1], head: [0, 1], vfx: [["dots", RED, 10, -1, 12, -1, 12, -2]], ms: 180 },
      { view: BARE, rh: [18, -1], head: [0, 1], vfx: [spikes(RED)], ms: 180 },
      { view: BARE, recolor: HAIR, vfx: [spikes(RED)], fx: [["star", 20, -4, WHITE]], in: 1, ms: 300 },
      { view: BARE, ms: 400 },
    ]),
    // Startled: a grenade jumps off his belt and he juggles it, fumbling, until he has it.
    startle: { loop: false, frames: [
      F({ view: BARE, ...OFF, dy: -2, vfx: nade(18, 16), fx: [["bang", 12, -8, FLASH]], ms: 100 }),
      F({ view: BARE, lh: [12, 9], ...OFF, dy: -1, vfx: nade(15, 5), ms: 110 }),
      F({ view: BARE, rh: [22, 6], ...OFF, vfx: nade(22, 2), fx: [["drop", 9, -4]], ms: 110 }),
      F({ view: BARE, lh: [16, 9], ...OFF, vfx: nade(17, 7), ms: 120 }),
      F({ view: BARE, rh: [20, 12], ...OFF, vfx: nade(20, 10), ms: 300 }),
      F({ view: BARE, rh: [20, 12], ...OFF, blink: 1, vfx: nade(20, 10), ms: 160 }),
      F({ view: BARE, ms: 300 }),
    ] },
    // Basking: a lighter held up as at a gig, swaying slowly, eyes shut.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, lh: [6 + (k % 2), 4], head: [k === 0 ? -1 : k === 2 ? 1 : 0, 0], blink: 1,
      vfx: flame(6 + (k % 2), k >= 2), lamp: { x: 6 + (k % 2), y: 1, r: 8, c: "#ffb050" }, ms: 500 })) },
    // Threatening: turned to you, he pulls the pin with his beak and holds the live grenade up at you.
    threat: { loop: true, frames: [
      F({ view: FRONT, rh: [21, 9], ...OFF, vfx: nade(21, 7), recolor: HAIR, ms: 260 }),
      F({ view: FRONT, rh: [19, 6], ...OFF, head: [-1, 0], vfx: [...nade(19, 4), ["ring", 25, 5, 1, 1, BRASS, false]], fx: [["vein", 14, -6, RED]], ms: 160 }),
      F({ view: FRONT, rh: [21, 4], ...OFF, vfx: [...nade(21, 2), ["dots", FLASH, 22, 0]], recolor: HOT, lamp: { x: 22, y: 1, r: 6, c: "#ff8a3a" }, ms: 200 }),
      F({ view: FRONT, rh: [21, 4], ...OFF, vfx: [...nade(21, 2), ["dots", WHITE, 23, -1]], recolor: HAIR, ms: 200 }),
    ] },
    // Gaping: a yawn wide enough to show the gum.
    gape: { loop: true, frames: [
      F({ view: BARE, head: [0, -1], blink: 1, ms: 300 }),
      F({ view: BARE, head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [18, 24], dy: 1 }], vfx: [["dots", INK, 19, 6, 20, 6, 21, 6], ["dots", PINK, 22, 6]], ms: 500 }),
      F({ view: BARE, blink: 1, ms: 160 }), F({ view: BARE, ms: 500 }),
    ] },
    // Taking off: fist in the air and up he goes on the smoke.
    fly: { loop: true, frames: GK.rise([["dots", EMBER, 9, 36, 15, 36]]).map((f) => P(LH(6, 4), f)) },
    // Editing: a tag sprayed on the wall beside him, stroke by stroke.
    edit: { loop: true, frames: [3, 6, 9, 12].map((n, k) => F({ view: BARE, rh: [22 + (k % 2) * 3, 24], head: [1, 1],
      vfx: [can(23 + (k % 2) * 3, 22), ["dots", SPRAY, ...TAG.slice(0, n).flat()], ["dots", "#9ae8f4", TAG[n - 1][0] + 1, TAG[n - 1][1] - 1]], ms: 220 })) },
    // Planning: the shot drawn out first, a dotted arc to the mark.
    plan: { loop: true, frames: [1, 3, 5, 7, 7].map((n, k) => ({ gear: [0, -1], head: [1, 0], blink: k === 4 ? 1 : 0, vfx: [...dots(n), ...(n === 7 ? [X] : [])], ms: k === 3 ? 420 : 260 })) },
    // A helper sent: two fingers in the beak, a whistle, and Spike comes rolling in on his skateboard
    // with a grenade on his back, drops it at the Grenadier's boots and stays. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [21, 7], head: [1, 0], fx: [["note", 26, -6, WHITE]], ms: 260 }),
      F({ view: BARE, rh: [21, 7], head: [1, 0], fx: [["note", 28, -8, WHITE]], ms: 200 }),
      F({ view: BARE, head: [1, 1], vfx: rat(52, 30, true, true), ms: 120 }),
      F({ view: BARE, head: [1, 1], vfx: [...rat(42, 30, true, true), ["dots", SMOKE2, 53, 34, 55, 33]], ms: 120 }),
      F({ view: BARE, head: [1, 1], vfx: [...rat(32, 30, true, true), ["dots", SMOKE2, 43, 34]], ms: 120 }),
      F({ view: BARE, head: [1, 1], vfx: rat(26, 30, true, true), ms: 160 }),
      F({ view: BARE, head: [1, 1], vfx: [...rat(26, 30, true, false), ...nade(22, 33)], fx: [["spark", 24, 31, FLASH]], ms: 300 }),
      F({ view: BARE, blink: 1, vfx: [...rat(26, 30, true, false), ...nade(22, 33)], ms: 400 }),
    ] },
    // The web: a flare fired straight up; off to the side, another flare answers.
    web: { loop: true, frames: [
      F({ view: BARE, lh: [8, 4], head: [0, -1], vfx: [["dots", RED, 8, 2, 9, 2]], ms: 200 }),
      F({ view: BARE, lh: [8, 5], head: [0, -1], vfx: [["trail", 9, 2, 10, -6, RED], ...flash(8, 1)], ms: 90 }),
      F({ view: BARE, lh: [8, 5], head: [0, -1], vfx: [["burst", 11, -6, 3, RED]], lamp: { x: 11, y: -6, r: 10, c: "#ff5a3a" }, ms: 260 }),
      F({ view: BARE, head: [1, 0], vfx: [["dots", RED, 11, -3, 10, 0]], ms: 300 }),
      F({ view: BARE, head: [1, 0], vfx: [["trail", 30, 20, 30, 4, EMBER]], ms: 120 }),
      F({ view: BARE, head: [1, 0], vfx: [["burst", 30, 2, 3, EMBER]], recolor: HAIR, fx: [["star", 26, -4, FLASH]], ms: 360 }),
      F({ view: BARE, blink: 1, ms: 240 }),
    ] },

    // Context nearly full: the gig ran long. Turned to you, the mohawk sags flat, the gum bubble goes
    // limp and he wipes his brow with a fist.
    heavy: keys(true, [
      { view: FRONT, ...HAWK(1), head: [0, 1], band: 1, vfx: bubble(2, 22), ms: 500 },
      { view: FRONT, ...HAWK(2), head: [0, 1], band: 1, vfx: bubble(1, 22), ms: 400 },
      { view: FRONT, ...HAWK(2), rh: [17, 2], head: [0, 1], band: 1, in: 1, ms: 200 },
      { view: FRONT, ...HAWK(2), rh: [11, 2], head: [0, 1], band: 1, fx: [["drop", 20, 2]], ms: 260 },
      { view: FRONT, ...HAWK(2), head: [0, 2], band: 2, blink: 1, in: 1, ms: 700 },
    ]),
    // A tool failed and the job goes on: the drum jams with a clank. He bangs it once with the heel of
    // his fist, it spins free with a click, and the launcher comes back up.
    stumble: { loop: false, frames: [
      { gear: [0, -1], ms: 160 },
      { gear: [0, -1], fx: [["dot", 14, 12]], vfx: [["dots", SMOKE2, 13, 15, 12, 14]], ms: 220 },
      P(LH(13, 13), { gear: [0, -1], head: [0, 1], ms: 120 }),
      P(LH(13, 16), { gear: [0, 0], head: [0, 1], fx: [["bang", 6, -6, FLASH]], vfx: [["dots", WHITE, 12, 17, 15, 17]], ms: 90 }),
      P(LH(10, 16), { gear: [0, 0], recolor: HAIR, vfx: [["dots", BRASS, 12, 16]], ms: 160 }),
      { gear: [0, -1], fx: [["spark", 13, 16, WHITE]], ms: 140 },
      { head: [1, 0], ms: 500 },
    ] },
    // Before he sleeps: a huge stretch, both fists up, the gum dropping out of his beak, then the arms
    // fold and the mohawk starts to wilt.
    yawn: keys(false, [
      { view: BARE, ms: 160 },
      { view: BARE, lh: [5, 3], rh: [22, 3], head: [0, -1], in: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [18, 24], dy: 1 }], ms: 500 },
      { view: BARE, lh: [5, 3], rh: [22, 3], head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [18, 24], dy: 1 }], vfx: [["dots", PINK, 23, 9]], ms: 300 },
      { view: BARE, ...FOLD, in: 1, vfx: [["dots", PINK, 23, 35]], ms: 300 },
      { view: BARE, ...FOLD, ...HAWK(1, -1), blink: 1, head: [0, 1], vfx: [["dots", PINK, 23, 35]], ms: 900 },
    ]),
    // The user stopped him: turned to you, both palms up, "fine, fine", and the mohawk goes down.
    stopped: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [5, 12, 1], rh: [23, 12, 1], in: 1, ms: 360 },
      { view: FRONT, lh: [5, 11, 1], rh: [23, 11, 1], ...HAWK(1), ms: 260 },
      { view: FRONT, lh: [5, 12, 1], rh: [23, 12, 1], ...HAWK(2), blink: 1, ms: 160 },
      { view: FRONT, ...HAWK(1), in: 1, band: 1, ms: 700 },
    ]),
    // Out of turns until the plan resets: he blows bubble after bubble, one boot tapping fast.
    waiting: { loop: true, frames: [1, 2, 3, 0, 1, 2].map((r, k) => F({ view: BARE, head: [0, k === 2 ? -1 : 0], legs: k % 2 ? [TAP] : [],
      vfx: r ? bubble(r) : pop(), blink: k === 5 ? 1 : 0, ms: r ? 260 : 120 })) },
    // The checks passed: turned to you, both fists up, and a pink smoke grenade pops over him, the
    // mohawk burning.
    celebrate: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [5, 4], rh: [23, 4], in: 1, recolor: HAIR, ms: 160 },
      { view: FRONT, lh: [5, 3], rh: [23, 3], recolor: HOT, vfx: [["burst", 14, -4, 4, PINK], spikes(EMBER)], lamp: { x: 14, y: -2, r: 10, c: "#ff7ab8" }, ms: 160 },
      { view: FRONT, lh: [5, 4], rh: [23, 4], recolor: HAIR, vfx: [["burst", 14, -4, 6, PINK2], ["dots", PINK, 4, 2, 26, 1, 9, -3, 21, -4]], ms: 220 },
      { view: FRONT, lh: [5, 3], rh: [23, 3], recolor: HOT, vfx: [["dots", PINK, 3, 8, 27, 6, 8, 2, 22, 1], ["dots", PINK2, 12, -2, 17, -3]], fx: [["note", 25, -8, RED]], ms: 300 },
      { view: FRONT, blink: 1, in: 1, ms: 400 },
    ]),
    // The checks failed: sirens. Red and blue sweep over him, he flicks the spray can behind his back,
    // the mohawk flattens and he looks innocent.
    cops: { loop: true, frames: [
      F({ view: BARE, rh: [22, 14], vfx: [...siren(0), can(23, 11)], recolor: { w: "#d8d8f0" }, ms: 200 }),
      F({ view: BARE, rh: [24, 18], vfx: [...siren(1), can(25, 15)], recolor: { w: "#f0d0d0" }, fx: [["bang", 12, -8, RED]], ms: 140 }),
      F({ view: BARE, ...HAWK(1), head: [-1, 0], vfx: siren(0), recolor: { w: "#d8d8f0" }, ms: 200 }),
      F({ view: BARE, ...HAWK(1), head: [-1, 0], blink: 1, vfx: siren(1), recolor: { w: "#f0d0d0" }, fx: [["note", 24, -6, WHITE]], ms: 200 }),
      F({ view: BARE, ...HAWK(1), vfx: siren(0), recolor: { w: "#d8d8f0" }, fx: [["note", 26, -8, WHITE]], ms: 200 }),
      F({ view: BARE, ...HAWK(1), vfx: siren(1), recolor: { w: "#f0d0d0" }, ms: 200 }),
    ] },
    // An answer about to run out of time: turned to you, a grenade held up with its fuse lit and
    // burning down, the "!" flashing.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((n) => F({ view: FRONT, rh: [21, 8], ...OFF, recolor: n % 2 ? HOT : HAIR,
      legs: n % 2 ? [TAP] : [], vfx: [...nade(21, 5), fuse(n), bang(14, -8, n % 2 ? FLASH : EMBER)], lamp: { x: 23, y: 3, r: 5, c: "#ffb050" }, ms: 200 })) },
    // The gang at work beside him: Spike, then Roach, then Bandit.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = GK.bird("gypohierax");
  HEADS[NAME] = { rows: [
    "..R.R.R..", "..RRRRR..", ".wwwwwww.", ".wwwookbb", ".wwwwoobB", "...wHw...",
  ], pal: { R: "#d83a2a", w: "#ece8e4", o: "#f0a050", k: INK, b: "#e8dcb0", B: INK, H: "#ece8e4" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
