// Era IV. The Gold Chain Kingpin's own clips. Who he is, in every clip: everything is a show and he is
// always on stage (smooth, unhurried moves that land in a pose and a beat held for the glint); the
// shades are his face and come off only when something goes wrong (startle, fail, stopped, cops); the
// gold grill flashes when he is pleased; the rings, the medallion and the money do the talking. Both
// gold pistols are in his hands only to be shown or used (action, idle, threat, run, fly, stumble);
// every other clip has them tucked in his waistband ("bare", guns.js), and the clips that speak to you
// turn him three-quarters to you ("front"). His crew is an entourage of birds, each with its own job:
// Crow, the bouncer at the velvet rope; Polly, a parrot on a boombox, the hype; Rosa, a flamingo with
// gold spectacles who runs the money counter.
{
  const NAME = "Gold Chain Kingpin";
  const { BRASS, FLASH, WHITE, SMOKE, SMOKE2, RED, CASH, GOLD, INK, P, flash, shot, shell, smoke, bills, coins, bang } = GK;
  const GOLD2 = "#fff0a0", GOLDD = "#a07a24", FACE = "#6a7486", SKIN = "#7e5636", GLASS = "#2e6a3a", SCREEN = "#9ae8f4", COP = "#3a6aff";
  // Both pistols (gold frame, slide and pearl grips): the page checks they are the same in every frame.
  WEAPONS[NAME] = { name: "pair of gold pistols", chars: "PQV", cols: [19, 29], pivot: [22, 15], angle: -90 };
  const GRIN = { recolor: { Z: "#fff6c8" } };

  // His arms in the velvet sleeves (a step lighter than the coat, 3 px), bare fists with gold rings;
  // `up` shows the palm. A drawn arm takes the place of the drawn one, and of whatever it held.
  const arm = (sx, sy, drop) => (x, y, up) => ({ drop, draw: [["sleeve", sx, sy, x, y, "velvetArm", null, 1], ["glove", x, y, "leather", up]] });
  const LH = arm(5, 11, [{ chars: "a", rows: [19, 19], cols: [6, 17], to: "c" }, { chars: "PQHV", rows: [19, 23], cols: [17, 26] }, { chars: "AH", rows: [10, 21], cols: [3, 5] }]);
  const RH = arm(20, 11, [{ chars: "aPQVH", rows: [12, 18], cols: [20, 29] }, { chars: "AH", rows: [10, 21], cols: [20, 23] }]);
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const RESTL = [4, 20], RESTR = [22, 20];
  const TAP = { rows: [24, 35], cols: [13, 19], dy: -2 };
  const MED = (dy, dx = 0) => ({ moves: [{ chars: "M", rows: [15, 17], cols: [12, 15], dx, dy, to: "c" }] });
  // The shades off the face (they leave his own eye behind), or slid down the beak; FSHADES for the front.
  const SHADES = (dy, dx = 0) => ({ moves: [{ chars: "SZ", rows: [5, 5], cols: [13, 18], dx, dy }], vfx: [["dots", FACE, 13, 5, 14, 5, 15, 5, 18, 5], ["dots", WHITE, 16, 5], ["dots", INK, 17, 5]] });
  const FSHADES = (dy) => ({ moves: [{ chars: "SZ", rows: [5, 5], cols: [10, 18], dx: 0, dy }], vfx: [["dots", FACE, 10, 5, 11, 5, 14, 5, 15, 5, 18, 5], ["dots", WHITE, 12, 5, 16, 5], ["dots", INK, 13, 5, 17, 5]] });
  const ring = (x, y, c = GOLD) => ["dots", c, x, y];
  const peace = (x, y) => ["dots", SKIN, x - 1, y - 2, x - 1, y - 1, x + 1, y - 2, x + 1, y - 1];
  const NOGRIPS = { drop: { chars: "PV", rows: [20, 21], cols: [6, 17], to: "c" } };

  // A key pose: { view, lh, rh: [x, y, up], ...any frame field }; `go` makes the in-betweens. His are
  // slow and smooth: three or four in-betweens into a pose, then the hold.
  const F = ({ view, lh, rh, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, rest);
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    if (typeof p === "number" || typeof q === "number") return Math.round((p ?? 0) + ((q ?? 0) - (p ?? 0)) * t);
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const go = (a, b, n, ms = 60) => Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / (n + 1);
    return F({ view: a.view, lh: a.lh || b.lh ? mix(a.lh, b.lh, t, RESTL) : undefined, rh: a.rh || b.rh ? mix(a.rh, b.rh, t, RESTR) : undefined,
      head: mix(a.head, b.head, t, [0, 0]), ms });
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

  // Running: a strut, both pistols up and shining.
  RUN[NAME] = { back: { rows: [27, 35], cols: [5, 12] }, front: { rows: [27, 35], cols: [13, 20] }, top: 22, dust: [7, 18] };

  // Done: he makes it rain. A stack of bills fanned in his fist, flicked off one by one, all over.
  DONE[NAME] = keys(false, [
    { view: BARE, rh: [20, 12], ms: 160 },
    { view: BARE, rh: [22, 7], ...GRIN, vfx: bills(22, 4), in: 2, ms: 160 },
    { view: BARE, rh: [23, 5], vfx: bills(22, 2, 26, -2), ms: 140 },
    { view: BARE, rh: [22, 7], ...GRIN, vfx: bills(22, 4, 27, 3, 15, 0), ms: 140 },
    { view: BARE, rh: [23, 5], vfx: bills(22, 2, 28, 9, 11, 6, 19, -4), ms: 140 },
    { view: BARE, rh: [22, 7], ...GRIN, vfx: bills(28, 17, 8, 14, 24, 4), fx: [["star", 19, 6]], ms: 160 },
    { view: BARE, vfx: bills(28, 26, 6, 23, 25, 14), in: 2, ms: 200 },
    { view: BARE, ...GRIN, vfx: bills(28, 33, 6, 33, 25, 24), ms: 300 },
    { view: BARE, vfx: bills(28, 33, 6, 33, 25, 33), ms: 400 },
  ]).frames;

  // Sleep: arms folded on the coat, chin down into the fur collar, shades on; the medallion rises and
  // falls with each snore.
  const FOLD = { lh: [17, 18], rh: [9, 18] };
  SLEEP[NAME] = [
    F({ view: BARE, ...FOLD, head: [0, 1], band: 1, fx: [["zs", 23, -3]], ms: 1400 }),
    F({ view: BARE, ...FOLD, head: [0, 1], band: 1, ...MED(-1), fx: [["zs", 23, -3], ["z", 26, -8]], ms: 1400 }),
    F({ view: BARE, ...FOLD, head: [0, 1], ms: 700 }),
  ];

  // Approval: turned to you, a ringed finger up, the grill flashing gold, and so does the "!".
  APPROVAL[NAME] = [
    F({ view: FRONT, rh: [23, 6], ...GRIN, vfx: [ring(23, 6)], fx: [["star", 15, 8]], ms: 160 }),
    F({ view: FRONT, rh: [23, 5], ...GRIN, vfx: [bang(24, -7, GOLD), ring(23, 5, GOLD2)], lamp: { x: 15, y: 8, r: 7, c: "#ffd25a" }, ms: 300 }),
    F({ view: FRONT, rh: [23, 5], vfx: [bang(24, -7, GOLD2), ring(23, 5)], ms: 300 }),
    F({ view: FRONT, rh: [23, 6], ...GRIN, fx: [["spark", 16, 8]], vfx: [bang(24, -7, GOLD), ring(23, 6)], ms: 160 }),
  ];

  // Search: the shades slide down his beak and he sweeps the dark with his phone's light.
  const phoneAt = (x, y) => [["dots", INK, x, y, x + 1, y, x, y + 1, x + 1, y + 1, x, y + 2, x + 1, y + 2], ["dots", SCREEN, x + 1, y]];
  const beam = (x, y, dy) => ["dots", "#cfeef4", x + 3, y + dy, x + 5, y + dy * 2, x + 7, y + dy * 3, x + 4, y + dy + 1, x + 6, y + dy * 2 + 1];
  SEARCH[NAME] = [
    F({ view: BARE, rh: [23, 11], ...SHADES(1), vfx: phoneAt(24, 9), ms: 200 }),
    F({ view: BARE, rh: [23, 11], ...SHADES(1), head: [1, 0], vfx: [...phoneAt(24, 9), beam(24, 9, -1)], lamp: { x: 28, y: 7, r: 8, c: "#bfefff" }, ms: 260 }),
    F({ view: BARE, rh: [23, 11], ...SHADES(1), head: [1, 1], vfx: [...phoneAt(24, 9), beam(24, 9, 0)], lamp: { x: 29, y: 9, r: 8, c: "#bfefff" }, ms: 260 }),
    F({ view: BARE, rh: [23, 11], ...SHADES(1), head: [1, 1], vfx: [...phoneAt(24, 9), beam(24, 9, 1)], lamp: { x: 29, y: 12, r: 8, c: "#bfefff" }, ms: 260 }),
    F({ view: BARE, rh: [23, 11], vfx: phoneAt(24, 9), fx: [["bang", 18, -6, GOLD]], ms: 360 }),
  ];

  // Fail: the medallion snaps off its chain, drops, and lands between his sneakers. Head down, and the
  // shades slide off the beak.
  FAIL[NAME] = [
    F({ view: BARE, ...MED(2), fx: [["spark", 13, 13]], ms: 120 }),
    F({ view: BARE, ...MED(8), ms: 110 }),
    F({ view: BARE, ...MED(14, 1), head: [0, 1], ms: 110 }),
    F({ view: BARE, ...MED(17, 1), head: [0, 1], vfx: [["dots", GOLD2, 12, 33, 16, 33]], ms: 140 }),
    F({ view: BARE, ...MED(16, 1), head: [0, 2], ms: 100 }),
    F({ view: BARE, ...MED(17, 1), head: [0, 2], band: 1, ms: 800 }),
    F({ view: BARE, ...MED(17, 1), head: [0, 2], band: 1, ...SHADES(1), ms: 700 }),
  ];

  // Hello: turned to you, the peace sign up by the cap, a ring catching the light.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 120 },
    { view: FRONT, rh: [23, 5], in: 3, ms: 160 },
    { view: FRONT, rh: [23, 4], ...GRIN, vfx: [peace(23, 4), ring(22, 5)], ms: 260 },
    { view: FRONT, rh: [23, 4], vfx: [peace(23, 4), ring(22, 5, GOLD2)], fx: [["star", 25, 0]], ms: 260 },
    { view: FRONT, in: 3, ms: 400 },
  ]).frames;

  const phone = (k) => [...pix(17, 9, ["kkk", k ? "sws" : "wss", "sss", k ? "wss" : "sws", "kkk"], { k: INK, s: SCREEN, w: WHITE })];
  const bottle = (x, y) => pix(x, y, ["gg", "gg", "GG", "GG", "GG", "GG"], { g: GOLD, G: GLASS });
  const flip = (open) => open ? pix(9, 1, ["k.", "k.", "kk", "ks", "kk", "kk", "kk"], { k: INK, s: SCREEN }) : pix(9, 4, ["k.", "kk", "kk", "kk"], { k: INK });
  const stacks = (n) => { const out = []; [3, 5, 7, 9].slice(0, n).forEach((h, i) => { for (let j = 0; j < h; j++) out.push(["dots", j % 2 ? GOLD : GOLDD, 25 + i * 3, 35 - j, 26 + i * 3, 35 - j]); }); return out; };
  const SIGN = [[16, 16], [17, 15], [18, 16], [19, 15], [20, 16], [21, 15], [22, 16], [23, 15]];
  const paper = pix(15, 12, ["wwwwwwwww", "wkkwkkkww", "wwwwwwwww", "wwwwwwwww", "wwwwwwwww", "wwwwwwwww"], { w: "#e2e2e8", k: "#9a9aa8" });
  const watch = (x, y, k) => ["dots", k ? GOLD2 : GOLD, x, y, x + 1, y];
  const siren = (k) => [["dots", k ? RED : COP, 0, 4, 1, 4, 0, 5, 1, 5], ["dots", k ? COP : RED, 28, 4, 29, 4, 28, 5, 29, 5]];

  // His entourage, birds, each its own body and its own job. One is Crow, the bouncer: square in a
  // dark suit, shades and an earpiece, at a velvet rope on a gold post; he works the list, unhooks the
  // rope and hooks it back. Two adds Polly, a parrot on a boombox, the hype: she bobs, flaps and squawks
  // to the beat. Three adds Rosa, a flamingo on one leg in gold spectacles, who feeds bills into the
  // money counter and reads the count. The subagent clip is Crow walking in with his post; crew1-3 are
  // the entourage at work.
  const flipRows = (rows) => rows.map((r) => [...r].reverse().join(""));
  const CR = { k: "#4c4c66", K: "#7c7c9c", b: "#24242c", S: "#0a0a0e", w: "#d8d8e0", J: "#343a50", A: "#6a7494", W: "#e8e8f0", t: "#b0202a", o: "#14141a", c: "#8a5a2a", p: "#e8e4d8" };
  // Crow faces left by default; `right` turns him; arms: "cross", "list", "reach", "carry"; k: a step.
  const crow = (x, right, arms, k = 0) => {
    const r = [
      ".....kkkk...", "....kKKkkk..", "...kKkkkkkk.", ".bbSSSSkkkk.", "bbbbkkkkkkkw", "..bkkkkkkk.w",
      "...JJJWWJJJw", "..JJJJWtJJJJ", ".JJJJJWtJJJJ", ".JJJJJJJJJJJ", ".JJJJJJJJJJJ", ".JJJJJJJJJJJ", "..JJJJJJJJJ.",
      k === 1 ? ".JJJJ..JJJJ." : k === 2 ? "...JJJJJJJ.." : "..JJJJ.JJJJ.",
      k === 1 ? "JJJ.....JJJ." : k === 2 ? "...JJ..JJJ.." : "..JJJ...JJJ.",
      k === 1 ? "ooo.....oooo" : k === 2 ? "..ooo.oooo.." : ".oooo..oooo.",
    ];
    const set = (y, x0, s) => { r[y] = r[y].slice(0, x0) + s + r[y].slice(x0 + s.length); };
    if (arms === "cross") { set(9, 2, "KAAAAAA"); set(10, 3, "AAAAAAK"); }
    if (arms === "list") { set(7, 0, "pp"); set(8, 0, "pt"); set(9, 0, "ppA"); set(10, 0, "ccAA"); }
    if (arms === "reach") { set(9, 0, "KAAA"); }
    if (arms === "carry") { set(10, 0, "KAAA"); }
    if (right) r.forEach((row, i) => { r[i] = [...row].reverse().join(""); });
    return pix(x, 20, r, CR);
  };
  // The velvet rope: a gold post, and the rope hooked to Crow's hand (or let down).
  const post = (x, y = 0) => [["dots", GOLD, x, 29 + y, x, 30 + y, x, 31 + y, x, 32 + y, x, 33 + y, x, 34 + y], ["dots", GOLD2, x, 28 + y], ["dots", GOLDD, x - 1, 35 + y, x, 35 + y, x + 1, 35 + y]];
  const rope = (up) => ["dots", "#b0202a", ...(up ? [36, 29, 37, 29] : [36, 29, 36, 30, 36, 31, 36, 32])];
  const PR = { r: "#e0402e", R: "#ff7a5a", G: "#3aa04a", g: "#7ad07a", B: "#2e6ac8", y: "#e8c060", k: INK, W: "#f0e0a0", K: "#2a2a30", o: "#6a6a74", O: "#c8c8d4", h: "#4a4a54", M: GOLD };
  const polly = (k) => pix(40, 23 - (k % 2), k % 2
    ? ["..rr..", ".rrrr.", "WrkrrG", "WWrrGG", ".rrrGg", ".rrr.B", "..rr.B", "..yy.."]
    : ["..rr..", ".rrrr.", "Wrkrr.", "WWrrr.", ".rrGG.", ".rrGGB", "..rGGB", "..yy.."], PR);
  const box = (k) => pix(38, 31, ["..hhhhh..", "KKKKKKKKK", k ? "KOKKMKKOK" : "KoKKMKKoK", k ? "KOKMMMKOK" : "KoKMMMKoK", "KKKKKKKKK"], PR);
  const RS = { p: "#f08ab0", P: "#d0608e", q: "#ffb8d0", b: INK, B: "#e8e0c8", g: GOLD, l: "#c05080", k: INK };
  const rosa = (wing) => pix(52, 19, [
    "..ppp..", ".pgpp..", "bBpp...", "b..p...", "....p..", "....p..", "...p...", "...p...",
    wing ? "PPPPP.." : "..PPPP.", wing ? ".PPPPPP" : ".PPPPPP", "PPPPPPP", ".PqPPP.", "...l...", "...l...", "...l.l.", "...ll..", "..ll...",
  ], RS);
  const MC = { m: "#8a8a96", M: "#b8b8c4", k: INK, g: "#5ae87a", G: "#2a7a3a" };
  const counter = (n) => pix(47, 31, ["MMMMM", "MkkkM", n % 2 ? "mgGgm" : "mGgGm", "mmmmm", "k...k"], MC);
  const crew = (n, f) => {
    const out = [...post(37), rope(f !== 4 && f !== 5), ...crow(24, true, ["cross", "cross", "list", "list", "reach", "reach", "cross", "cross"][f])];
    if (f === 1) out.push(["dots", WHITE, 31, 23]);
    if (f === 3) out.push(["dots", "#5ae87a", 35, 28]);
    if (n > 1) out.push(...box(f % 2), ...polly(f));
    if (n > 2) out.push(...counter(f), ...rosa(f % 4 < 2), ...(f % 4 < 2 ? bills(48, 29 - (f % 2) * 2) : []));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => F({ view: BARE, head: f >= 4 ? [1, 0] : undefined,
    blink: f === 3 ? 1 : 0, ...(f === 6 ? GRIN : {}), vfx: crew(n, f), fx: n > 1 && f % 4 === 0 ? [["note", 43, 14, GOLD]] : [], ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: knuckles under the beak, a big ring catching the light now and then.
    think: keys(true, [
      { view: BARE, rh: [19, 10], vfx: [ring(20, 10)], ms: 400 },
      { view: BARE, rh: [19, 10], vfx: [ring(20, 10, GOLD2)], fx: [["star", 21, 8]], ms: 160 },
      { view: BARE, rh: [19, 10], head: [0, -1], vfx: [ring(20, 10)], ms: 500 },
      { view: BARE, rh: [18, 10], vfx: [ring(19, 10)], ms: 300 },
    ]),
    // Reading: scrolling his phone in both hands, the screen lighting the shades.
    read: { loop: true, frames: [0, 1, 0].map((k, i) => F({ view: BARE, lh: [16, 14], rh: [19, 14], head: [0, 1], vfx: phone(k),
      ...(i === 2 ? GRIN : { lamp: { x: 18, y: 10, r: 5, c: "#bfefff" } }), ms: i === 2 ? 300 : 400 })) },
    // Asking: he flips a gold coin and lets it decide.
    question: { loop: true, frames: [
      F({ view: BARE, rh: [21, 12], vfx: [coins(22, 11)], ms: 160 }),
      F({ view: BARE, rh: [21, 11], vfx: [coins(22, 4, 22, 5)], ms: 120 }),
      F({ view: BARE, rh: [21, 11], head: [0, -1], vfx: [coins(22, -2, 23, -2)], fx: [["ask", 26, -6, GOLD]], ms: 160 }),
      F({ view: BARE, rh: [21, 11], head: [0, -1], vfx: [coins(22, 4, 22, 5)], fx: [["ask", 26, -6, GOLD]], ms: 120 }),
      F({ view: BARE, rh: [21, 12], vfx: [coins(22, 11)], fx: [["ask", 26, -6, GOLD]], ms: 600 }),
    ] },
    // Listening: turned to you, a hand cupped behind the ear, the gold earring swinging.
    listen: { loop: true, frames: [
      F({ view: FRONT, lh: [6, 6, 1], vfx: [["arc", 5, 6, 3, 150, 210, SMOKE, 1]], ms: 260 }),
      F({ view: FRONT, lh: [6, 6, 1], recolor: { Z: GOLD2 }, vfx: [["arc", 5, 6, 4, 150, 210, SMOKE2, 1]], ms: 260 }),
      F({ view: FRONT, lh: [6, 6, 1], head: [0, 1], ms: 400 }),
    ] },
    // Speaking: turned to you, an open hand sweeping, every word flashing the grill.
    speak: { loop: true, frames: [
      F({ view: FRONT, rh: [23, 10, 1], ...GRIN, fx: [["talk", 24, -6, GOLD]], ms: 160 }),
      F({ view: FRONT, rh: [25, 8, 1], fx: [["talk", 24, -6, WHITE]], ms: 140 }),
      F({ view: FRONT, rh: [24, 9, 1], ...GRIN, fx: [["talk", 24, -6, GOLD], ["star", 15, 8]], ms: 160 }),
      F({ view: FRONT, rh: [23, 10, 1], ms: 300 }),
    ] },
    // Dancing: a shoulder shimmy, fists low and loose, the medallion swinging the other way.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, dx: [0, 1, 0, -1][k], ...MED(0, [0, -1, 0, 1][k]), ...(k % 2 ? GRIN : {}),
      lh: [5, [15, 13, 15, 17][k]], rh: [22, [15, 17, 15, 13][k]],
      fx: k === 1 ? [["note", 25, -5, GOLD]] : k === 3 ? [["star", 14, 14]] : [], ms: 200 })) },
    // Swallowing (a dropped file): the cork pops off a gold-topped bottle, and he drinks from it.
    swallow: keys(false, [
      { view: BARE, rh: [20, 12], vfx: bottle(21, 6), ms: 240 },
      { view: BARE, rh: [20, 12], vfx: [...bottle(21, 6), ["dots", GOLD, 22, 2], ["dots", WHITE, 21, 4, 23, 3, 22, 5]], fx: [["bang", 26, -6, GOLD]], ms: 160 },
      { view: BARE, rh: [21, 8], head: [0, -1], vfx: [...bottle(22, 2), ["dots", WHITE, 24, 1, 25, 0]], in: 2, ms: 420 },
      { view: BARE, rh: [20, 12], vfx: bottle(21, 6), in: 2, ms: 200 },
      { view: BARE, band: 1, ...GRIN, in: 2, ms: 300 }, { view: BARE, ms: 300 },
    ]),
    // Preening: he polishes the medallion with his cuff until it shines.
    preen: keys(false, [
      { view: BARE, lh: [12, 16], head: [0, 1], in: 3, ms: 160 },
      { view: BARE, lh: [15, 17], head: [0, 1], ms: 140 },
      { view: BARE, lh: [12, 16], head: [0, 1], ms: 140 },
      { view: BARE, lh: [15, 17], head: [0, 1], ms: 140 },
      { view: BARE, recolor: { M: GOLD2 }, fx: [["star", 13, 13]], in: 3, ms: 300 },
      { view: BARE, ...GRIN, ms: 400 },
    ]),
    // Startled: the shades jump off his face, and for once you see his eyes. He puts them right back.
    startle: { loop: false, frames: [
      F({ view: BARE, ...SHADES(-6), dy: -2, fx: [["bang", 10, -8, FLASH]], ms: 120 }),
      F({ view: BARE, ...SHADES(-9), dy: -1, fx: [["bang", 10, -8, FLASH]], ms: 160 }),
      F({ view: BARE, ...SHADES(-5), ms: 140 }),
      F({ view: BARE, rh: [17, 5], ...SHADES(-1), ms: 160 }),
      F({ view: BARE, rh: [17, 5], ms: 200 }),
      F({ view: BARE, ...GRIN, ms: 400 }),
    ] },
    // Basking: leaning back, a hand behind the head, the sun crossing the shades.
    sun: { loop: true, frames: [13, 14, 15, 16, 17, 18].map((x, k) => F({ view: BARE, lh: [8, 3],
      head: [0, -1], vfx: [["dots", WHITE, x, 5]], ...(k === 5 ? GRIN : {}), lamp: { x: 20, y: -4, r: 10, c: "#ffe08a" }, ms: k === 5 ? 500 : 260 })) },
    // Threatening: both pistols up and turned, gold flashing down them, the grill bared.
    threat: { loop: true, frames: [
      { gear: [0, -2], ...GRIN, ms: 300 },
      { gear: [0, -2], recolor: { Z: "#fff6c8", P: GOLD2 }, fx: [["star", 27, 10], ["vein", 22, -7, RED]], ms: 140 },
      { gear: [0, -2], recolor: { Z: "#fff6c8", Q: GOLD2 }, fx: [["star", 24, 15]], ms: 140 },
      { gear: [0, -1], ...GRIN, ms: 360 },
    ] },
    // Gaping: a yawn that shows every gold tooth.
    gape: { loop: true, frames: [
      F({ view: BARE, head: [0, -1], ms: 300 }),
      F({ view: BARE, head: [0, -1], moves: [{ chars: "ZbB", rows: [7, 8], cols: [18, 23], dy: 1 }], vfx: [["dots", INK, 20, 7, 21, 7], ["dots", GOLD2, 18, 7, 19, 7]], ms: 500 }),
      F({ view: BARE, head: [0, -1], moves: [{ chars: "ZbB", rows: [7, 8], cols: [18, 23], dy: 1 }], vfx: [["dots", INK, 20, 7, 21, 7], ["dots", GOLD2, 18, 7, 19, 7]], fx: [["star", 18, 4]], ms: 300 }),
      F({ view: BARE, ms: 500 }),
    ] },
    // Taking off: both pistols shining, bills fluttering down from where he was.
    fly: { loop: true, frames: GK.rise(bills(4, 30, 20, 32)) },
    // Editing: he signs a contract with a gold pen, with a flourish at the end.
    edit: { loop: true, frames: [2, 4, 6, 8].map((n, k) => F({ view: BARE, lh: [14, 16], rh: [SIGN[n - 1][0] + 1, 18],
      head: [0, 1], vfx: [...paper, ["dots", GOLD, ...SIGN.slice(0, n).flat()], ["dots", GOLD2, SIGN[n - 1][0] + 1, 17]], ...(k === 3 ? GRIN : {}), ms: k === 3 ? 360 : 220 })) },
    // Planning: stacks of gold coins set out, each taller than the last.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => F({ view: BARE, rh: [24, 19], head: [1, 2],
      vfx: [...stacks(n), ["dots", SKIN, 26, 19 + (n % 4)]], ...(k === 4 ? GRIN : {}), fx: k === 4 ? [["star", 35, 24]] : [], ms: k === 3 ? 420 : 280 })) },
    // A helper sent: a snap of the fingers, and Crow walks in carrying his gold post, plants it, takes
    // his place by the boss, hooks the rope and folds his arms. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [21, 7], head: [1, 0], fx: [["spark", 22, 5, GOLD]], ms: 260 }),
      F({ view: BARE, head: [1, 0], vfx: [...crow(46, false, "carry", 1), ...post(45, -1)], ms: 150 }),
      F({ view: BARE, head: [1, 0], vfx: [...crow(40, false, "carry", 2), ...post(39, -1)], ms: 150 }),
      F({ view: BARE, head: [1, 0], vfx: [...post(37), ...crow(38, false, "reach", 0)], ms: 220 }),
      F({ view: BARE, head: [1, 0], vfx: [...post(37), ...crow(31, false, "", 1)], ms: 150 }),
      F({ view: BARE, head: [1, 0], vfx: [...post(37), ...crow(25, false, "", 2)], ms: 150 }),
      F({ view: BARE, head: [1, 0], vfx: [...crow(24, true, "reach"), ...post(37), rope(true)], ms: 240 }),
      F({ view: BARE, head: [1, 0], ...GRIN, vfx: [...crow(24, true, "cross"), ...post(37), rope(true), ["dots", WHITE, 31, 23]], ms: 500 }),
    ] },
    // The web: an old gold flip phone at his ear. It flips open, the call goes out, and the answer is money.
    web: { loop: true, frames: [
      F({ view: BARE, lh: [9, 9], head: [-1, 0], vfx: flip(false), ms: 220 }),
      F({ view: BARE, lh: [9, 9], head: [-1, 0], vfx: flip(true), ms: 160 }),
      F({ view: BARE, lh: [9, 9], head: [-1, 0], vfx: [...flip(true), ["arc", 9, -2, 3, -140, -40, SMOKE, 1]], ms: 180 }),
      F({ view: BARE, lh: [9, 9], head: [-1, 0], vfx: [...flip(true), ["arc", 9, -2, 5, -140, -40, SMOKE2, 1]], ms: 180 }),
      F({ view: BARE, lh: [9, 9], head: [-1, 1], ...GRIN, vfx: [...flip(true), coins(26, 0, 28, 2, 27, 5)], fx: [["star", 28, -4, GOLD]], ms: 360 }),
      F({ view: BARE, ms: 240 }),
    ] },

    // Context nearly full: the show ran long. Turned to you, chin sinking, the medallion heavy on its
    // chain, he fans himself with a bill.
    heavy: keys(true, [
      { view: FRONT, ...MED(1), head: [0, 1], band: 1, rh: [21, 8], vfx: bills(21, 5), ms: 300 },
      { view: FRONT, ...MED(1), head: [0, 1], band: 1, rh: [21, 7], vfx: bills(21, 3), ms: 300 },
      { view: FRONT, ...MED(2), head: [0, 2], band: 2, rh: [21, 8], vfx: bills(21, 5), fx: [["drop", 9, 2]], ms: 400 },
      { view: FRONT, ...MED(2), head: [0, 2], band: 2, blink: 1, rh: [21, 7], vfx: bills(21, 3), ms: 600 },
    ]),
    // A tool failed and the job goes on: the top pistol only clicks. He shakes it, blows down the barrel,
    // and it shines again.
    stumble: { loop: false, frames: [
      { gear: [0, -1], ms: 160 },
      { gear: [0, -1], fx: [["dot", 30, 9]], ms: 260 },
      { gear: [0, 0], head: [1, 1], ms: 90 }, { gear: [0, -2], head: [1, 1], ms: 90 }, { gear: [0, 0], head: [1, 1], ms: 90 },
      { gear: [0, -2], head: [1, 0], vfx: [["dots", SMOKE2, 25, 10, 27, 10]], ms: 260 },
      { gear: [0, -1], ...GRIN, fx: [["star", 28, 12]], ms: 300 },
      { ms: 400 },
    ] },
    // Before he sleeps: a slow stretch, both fists up, every gold tooth in the yawn; then the arms fold.
    yawn: keys(false, [
      { view: BARE, ms: 160 },
      { view: BARE, lh: [4, 3], rh: [23, 3], head: [0, -1], in: 3, moves: [{ chars: "ZbB", rows: [7, 8], cols: [18, 23], dy: 1 }], vfx: [["dots", INK, 20, 7, 21, 7], ["dots", GOLD2, 18, 7, 19, 7]], ms: 600 },
      { view: BARE, lh: [4, 3], rh: [23, 3], head: [0, -1], fx: [["star", 18, 4]], ms: 300 },
      { view: BARE, ...FOLD, in: 3, ms: 300 },
      { view: BARE, ...FOLD, head: [0, 1], band: 1, ms: 900 },
    ]),
    // The user stopped him: turned to you, palms up, "all right, all right"; the shades come down the beak
    // and he looks at you over them.
    stopped: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [4, 13, 1], rh: [24, 13, 1], in: 3, ms: 300 },
      { view: FRONT, lh: [4, 12, 1], rh: [24, 12, 1], ...FSHADES(1), ms: 500 },
      { view: FRONT, lh: [4, 12, 1], rh: [24, 12, 1], ...FSHADES(1), blink: 1, ms: 160 },
      { view: FRONT, ...FSHADES(1), in: 3, band: 1, ms: 700 },
    ]),
    // Out of turns until the plan resets: he checks the gold watch on his wrist, again, and again, one
    // sneaker tapping.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, lh: [15, 14], head: k % 3 === 2 ? [1, 0] : [0, 1],
      legs: k % 2 ? [TAP] : [], vfx: [watch(14, 15, k === 1)], fx: k === 1 ? [["star", 16, 13, GOLD]] : [], blink: k === 5 ? 1 : 0, ms: 280 })) },
    // The checks passed: turned to you, both fists up, and gold coins rain over him, the grill shining.
    celebrate: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [4, 4], rh: [24, 4], in: 3, ...GRIN, vfx: [coins(10, -3, 18, -5)], ms: 180 },
      { view: FRONT, lh: [4, 3], rh: [24, 3], ...GRIN, vfx: [coins(6, 2, 13, -1, 20, 0, 25, -2)], fx: [["star", 15, 8, GOLD]], lamp: { x: 15, y: 8, r: 8, c: "#ffd25a" }, ms: 200 },
      { view: FRONT, lh: [4, 4], rh: [24, 4], ...GRIN, vfx: [coins(3, 10, 11, 6, 21, 7, 27, 4), ...bills(8, 2, 18, -1)], ms: 220 },
      { view: FRONT, lh: [4, 3], rh: [24, 3], vfx: [coins(2, 20, 26, 16), ...bills(6, 12, 20, 10)], fx: [["note", 25, -8, GOLD]], ms: 300 },
      { view: FRONT, ...GRIN, in: 3, vfx: [coins(3, 34, 25, 34)], ms: 400 },
    ]),
    // The checks failed: sirens. Red and blue sweep over him; the pistols slide down under the coat,
    // the shades come off and both hands go up, all innocence.
    cops: { loop: true, frames: [
      F({ view: BARE, vfx: siren(0), recolor: { F: "#d8d8f0" }, fx: [["bang", 12, -8, RED]], ms: 200 }),
      F({ view: BARE, ...NOGRIPS, vfx: siren(1), recolor: { F: "#f0d0d0" }, ms: 200 }),
      F({ view: BARE, ...NOGRIPS, ...SHADES(3), lh: [4, 5, 1], rh: [23, 5, 1], vfx: [...siren(0), ...SHADES(3).vfx], recolor: { F: "#d8d8f0" }, ms: 200 }),
      F({ view: BARE, ...NOGRIPS, ...SHADES(3), lh: [4, 5, 1], rh: [23, 5, 1], vfx: [...siren(1), ...SHADES(3).vfx], recolor: { F: "#f0d0d0" }, fx: [["note", 24, -6, WHITE]], ms: 200 }),
      F({ view: BARE, ...NOGRIPS, ...SHADES(3), lh: [4, 5, 1], rh: [23, 5, 1], vfx: [...siren(0), ...SHADES(3).vfx], recolor: { F: "#d8d8f0" }, fx: [["note", 26, -8, WHITE]], ms: 200 }),
      F({ view: BARE, ...NOGRIPS, ...SHADES(3), lh: [4, 5, 1], rh: [23, 5, 1], blink: 1, vfx: [...siren(1), ...SHADES(3).vfx], recolor: { F: "#f0d0d0" }, ms: 200 }),
    ] },
    // An answer about to run out of time: turned to you, he taps the gold watch on his wrist at you,
    // the "!" flashing gold.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((n) => F({ view: FRONT, lh: [10, 13], rh: n % 2 ? [13, 12] : [14, 10],
      legs: n % 2 ? [TAP] : [], vfx: [watch(9, 14, n % 2), bang(24, -8, n % 2 ? GOLD2 : GOLD)], ...(n % 2 ? GRIN : {}), ms: 200 })) },
    // The entourage at work beside him: Crow, then Polly, then Rosa.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = GK.bird("gyps-africanus");
  HEADS[NAME] = { rows: [
    "..RRRR...", ".RRRRRR..", "RRffffff.", ".fZSSZbb.", ".ffffZbbB", "...FHF...",
  ], pal: { R: "#d83a2a", f: "#6a7486", Z: GOLD, S: "#0e0e12", b: "#2b2a33", B: "#3e3632", F: "#e6e6ec", H: "#e6e6ec" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
