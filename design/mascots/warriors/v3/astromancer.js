// Era I. The Vesper Astromancer's own clips, every one of them here. Who he is, in every clip: a
// cinereous vulture who reads the night sky, gentle, dreamy and a little absent: his head is always
// tilted up, he answers in constellations, and he is never quite awake by day. The star in his staff's
// crescent is his familiar and his mood: blue and calm, white when something delights him, amber while
// he waits on you, red in his rare anger, a dim night-light when he dozes. The stars sewn on his robe
// come loose and fly round him, the star on his cowl's tip winks back at him, the little astrolabe at
// his belt glows with the staff, and the moon is his clock: it goes round its phases while he waits.
// At rest the staff stands in his near hand; when that hand has other work it goes ("bare", core.js),
// and the clips that speak to you turn him to you ("front"). His crew is a small observatory: an owl
// at a brass telescope, a mouse turning the orrery, and a cat who only watches the comets.
{
  const NAME = "Vesper Astromancer";
  const STAR = "#cfe4ff", BLUE = "#7cc4ff", DEEPB = "#3a6ad0", NAVY = "#1c2554", WHITE_ = "#ffffff";
  const AMBER = "#ffb347", RAGE = "#ff5a4a", GOLD = "#d0a64a", BRASS = "#b8862e", INK = "#0c0e1c";
  const COP = "#3a6aff", SIREN = "#ff4a5a", GREEN = "#7ad86a", SWEAT = "#8ab4ff";
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    if (a.recolor || p.recolor) o.recolor = { ...a.recolor, ...p.recolor };
    return o;
  }, {});

  // The staff leaves the drawing and is drawn at a hand; the hand at rest covers the wood under it.
  // Its columns only: the astrolabe on his belt is the same silver and blue.
  WEAPONS[NAME] = { name: "staff", chars: "mMOWxX", cols: [21, 29], pivot: [25.5, 16], angle: -90, fill: [25, 15, 16, "x"] };

  // His arms: a starlit sleeve a step lighter than the cape, 3 px, a silver cuff, a leather hand. Each
  // drops the arm it replaces and puts back what lay under it (cowl, capelet, robe).
  const ARM = "ywuiINn";
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const DROP = [{ chars: ARM, rows: [14, 16], cols: [14, 17], to: "c" }, { chars: ARM, rows: [17, 23], cols: [14, 17], to: "r" }];
  const DROPR = [{ chars: ARM, rows: [14, 15], cols: [23, 25], to: "c" }, { chars: ARM, rows: [16, 16], cols: [22, 25], to: "t" }, { chars: ARM, rows: [14, 23], cols: [22, 27] }];
  const DROPL = [{ chars: ARM, rows: [14, 15], cols: [4, 6], to: "C" }, { chars: ARM, rows: [16, 16], cols: [4, 7], to: "t" }, { chars: ARM, rows: [14, 23], cols: [2, 7] }];
  const sl = (sx, sy, hx, hy) => ["sleeve", sx, sy, hx, hy, "starS", null, 1];
  // In profile: the staff at the near hand (grip at hx, hy, the star at `ang`), or the hand free.
  const SP = (hx, hy, ang) => ({ side: "bare", drop: DROP, draw: [sl(15, 15, hx, hy), ["weapon", hx, hy, ang], ["fist", hx, hy, "leather"]] });
  const HAND = (hx, hy, up) => ({ side: "bare", drop: DROP, draw: [sl(15, 15, hx, hy), ["glove", hx, hy, "leather", up]] });
  // Turned to you: the staff in his right hand (your right), the left hand free.
  const SPF = (hx, hy, ang) => ({ side: "front", drop: DROPR, draw: [sl(24, 15, hx, hy), ["weapon", hx, hy, ang], ["fist", hx, hy, "leather"]] });
  const HANDL = (hx, hy, up) => ({ side: "front", drop: DROPL, draw: [sl(5, 15, hx, hy), ["glove", hx, hy, "leather", up]] });
  const STANDF = [25, 18];
  const REST = SP(25, 16, -90);

  // Where the star sits when the staff is held at (hx, hy) pointing at `ang`.
  const R2 = (a) => (a * Math.PI) / 180;
  const orb = (hx, hy, ang) => [Math.round(hx - 0.5 + 13 * Math.cos(R2(ang))), Math.round(hy + 13 * Math.sin(R2(ang)))];
  const lit = (x, y, r = 12) => ({ x, y, r, c: BLUE });
  // The star's moods (the astrolabe at his belt with it).
  const BRIGHT = { recolor: { O: WHITE_ } }, DIM = { recolor: { O: "#2a4a7a", W: "#5a7ab0" } }, HALF = { recolor: { O: "#4a7ab8", W: "#9ac4f0" } };
  const AMB = { recolor: { O: AMBER, W: "#fff1c8" } }, WRATH = { recolor: { O: RAGE, W: "#ffd0b0", e: RAGE } };
  const OUT = { recolor: { O: "#141a3a", W: NAVY } };
  // His own sparkle: a star of rays in his blue, the tips pale, the heart white.
  const tw = (x, y, r, c = BLUE) => [["dots", c, ...[1, 2, 3, 4].slice(0, Math.max(1, r - 1)).flatMap((d) => [x + d, y, x - d, y, x, y + d, x, y - d])],
    ["dots", STAR, x + r, y, x - r, y, x, y + r, x, y - r, ...(r > 2 ? [x + r - 1, y - r + 1, x - r + 1, y - r + 1, x + r - 1, y + r - 1, x - r + 1, y + r - 1] : [])], ["dots", WHITE_, x, y]];
  // The robe's stars, as drawn: they leave and come back.
  const ROBE = [[10, 23], [15, 25], [5, 27], [12, 30]];
  const HIDE = { recolor: { S: "#26286a" } }, SHINE = { recolor: { S: WHITE_ } };
  // The cowl's tip and its star: it flops, perks and droops on its own.
  const TIP = (dx, dy) => ({ lift: { chars: "SQCc", rows: [0, 3], cols: [0, 9], dx, dy } });
  // A constellation: its stars, and the lines between them drawn so far.
  const sky = (pts, lines, c = STAR, lc = DEEPB) => [...lines.map(([i, j]) => ["trail", pts[i][0], pts[i][1], pts[j][0], pts[j][1], lc]), ["dots", c, ...pts.flat()]];
  const ring = (cx, cy, rx, ry, n, phase) => Array.from({ length: n }, (_, k) => {
    const a = phase + (k / n) * Math.PI * 2;
    return [Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry)];
  });
  const wisp = (x, y, k) => ["dots", k ? STAR : BLUE, x, y, x - 1, y, x + 1, y, x, y - 1, x, y + 1];
  // The moon, his clock: k is its phase, 0 new to 4 full.
  const MOONS = [
    [".nnn.", "nnnnn", "nnnnn", "nnnnn", ".nnn."], [".nnM.", "nnnMM", "nnnMM", "nnnMM", ".nnM."], [".nMM.", "nnMMM", "nnMMM", "nnMMM", ".nMM."],
    [".MMM.", "nMMMM", "nMMMM", "nMMMM", ".MMM."], [".MMM.", "MMMMM", "MMMMM", "MMMMM", ".MMM."],
  ];
  const moon = (x, y, k) => pix(x, y, MOONS[k], { n: "#1a2048", M: "#e8eef8" });

  ANIM[NAME] = {
    head: { chars: "dcCQSgGfhPkKeTt", rows: [0, 12], cols: [0, 19] }, eyes: { chars: "e", to: "f" }, glow: { e: BLUE, S: WHITE_ }, top: [11, -7],
    gear: { chars: "mMOWxXNn", rows: [0, 35], cols: [23, 29] },
    // Taps the staff on the ground: the star flares and a ring of light runs out.
    work: [
      { ms: 240 }, { gear: [0, -1], ms: 140 },
      { recolor: { O: WHITE_ }, vfx: [["ring", 25, 35, 4, 1, BLUE, true]], lamp: lit(25, 3, 15), ms: 160 },
      { vfx: [["ring", 25, 35, 7, 1, DEEPB, true]], ms: 160 }, { ms: 300 },
    ],
  };

  // Attack: starfall. He lifts the staff, draws a constellation in the sky star by star, points, and
  // calls one star down: it falls burning blue and bursts on the ground far off.
  const C5 = [[32, 4], [38, 0], [45, 3], [51, -1], [56, 4]];
  const C5L = [[0, 1], [1, 2], [2, 3], [3, 4]];
  const fall = (x0, y0, x1, y1) => [["trail", x0, y0, x1, y1, BLUE], ["trail", x0 + 1, y0 - 2, x1 + 1, y1 - 2, DEEPB], ...tw(x1, y1, 2, BLUE)];
  const UP = SP(24, 13, -90), AIM = SP(24, 14, -55);
  ACTIONS[NAME] = [
    P(UP, BRIGHT, { head: [1, -1], vfx: [["ring", 24, 0, 3, 3, BLUE, true]], lamp: lit(24, 0, 13), ms: 220 }),
    P(UP, { head: [1, -1], vfx: [["trail", 25, 0, 32, 4, BLUE], ...sky(C5.slice(0, 1), [])], lamp: lit(24, 0), ms: 130 }),
    P(UP, { head: [1, -1], vfx: [["trail", 25, 0, 38, 0, BLUE], ...sky(C5.slice(0, 2), [[0, 1]])], lamp: lit(24, 0), ms: 130 }),
    P(UP, { head: [1, -1], vfx: [["trail", 25, 0, 45, 3, BLUE], ...sky(C5.slice(0, 4), C5L.slice(0, 3))], lamp: lit(24, 0), ms: 150 }),
    P(AIM, SHINE, { lean: 1, vfx: sky(C5, C5L, WHITE_, BLUE), glow: 1, lamp: lit(34, 5, 10), ms: 200 }),
    P(AIM, { lean: 1, vfx: [...sky(C5, C5L, STAR), ...fall(52, -6, 50, 14)], glow: 1, ms: 70 }),
    P(AIM, { lean: 1, vfx: [...sky(C5, [], STAR), ...fall(50, 8, 48, 31)], ms: 70 }),
    P(AIM, { vfx: [...tw(48, 32, 6, BLUE), ["ring", 48, 35, 6, 1, STAR, false], ["dots", DEEPB, 32, 4, 45, 3, 56, 4]], ms: 110 }),
    { vfx: [["ring", 48, 35, 11, 2, DEEPB, true], ["dots", STAR, 42, 28, 54, 27, 45, 24, 51, 23]], ms: 170 },
    { vfx: [["dots", DEEPB, 41, 32, 55, 31, 46, 29, 50, 28]], ms: 220 },
    { ms: 380 },
  ];

  // Running a command: the robe gathered up, the staff carried forward like a lantern.
  RUN[NAME] = { back: { rows: [34, 35], cols: [3, 8] }, front: { rows: [34, 35], cols: [9, 15] }, hem: [29, 33], top: 22, dust: [5, 13], extra: SP(23, 15, -70) };

  // Done: the stars on his robe come loose, circle him, rise into a crown over his cowl, flash, and
  // fall back into the cloth.
  const crown = [[5, -3], [9, -6], [14, -7], [19, -6], [23, -3]];
  const CL = [[0, 1], [1, 2], [2, 3], [3, 4]];
  DONE[NAME] = [
    { glow: 1, ms: 180 },
    P(SHINE, { vfx: [["dots", BLUE, ...ROBE.flatMap(([x, y]) => [x - 1, y, x + 1, y])]], glow: 1, ms: 140 }),
    P(HIDE, { vfx: [["dots", STAR, 10, 19, 16, 21, 4, 23, 13, 26]], ms: 110 }),
    P(HIDE, { vfx: [["dots", STAR, 7, 13, 19, 14, 2, 17, 15, 19]], ms: 110 }),
    ...[0, 0.5, 1].map((p) => P(HIDE, { head: [0, -1], vfx: [["ring", 11, 13, 14, 5, NAVY, true], ["dots", STAR, ...ring(11, 13, 14, 5, 4, p).flat()]], glow: 1, ms: 140 })),
    P(HIDE, { head: [0, -1], vfx: sky(crown, CL, STAR, DEEPB), glow: 1, ms: 260 }),
    P(HIDE, BRIGHT, { head: [0, -1], vfx: [...sky(crown, CL, WHITE_, BLUE), ...tw(14, -7, 2, BLUE)], glow: 1, lamp: lit(14, -4, 16), ms: 160 }),
    P(HIDE, { vfx: [["dots", STAR, 6, 8, 10, 12, 18, 13, 22, 9]], ms: 140 }),
    P(SHINE, { vfx: [["dots", BLUE, ...ROBE.flatMap(([x, y]) => [x, y - 2])]], glow: 1, ms: 200 }),
    { ms: 500 },
  ];

  // Idle: a mote of starlight slips out of the crescent and circles the star; he watches it go round,
  // then flicks it and it pops into sparkles.
  const MOTE = [[29, 3], [28, 0], [25, -1], [22, 0], [21, 3], [22, 6], [25, 7], [28, 6]];
  IDLE[NAME] = idleOf([
    ...MOTE.map(([x, y], i) => ({ head: [1, i < 4 ? -1 : 0], vfx: [["dots", STAR, x, y]], ms: 150 })),
    { head: [1, -1], blink: 1, vfx: [["dots", STAR, 29, 3]], ms: 120 },
    P(BRIGHT, { head: [1, -1], vfx: tw(29, 2, 2, BLUE), lamp: lit(26, 3, 15), glow: 1, ms: 160 }),
    { head: [1, 0], vfx: [["dots", STAR, 30, -1, 32, 3, 31, 6]], ms: 220 },
  ]);

  // Sleep: the cowl slumps over his eyes, the tip droops, the star dims to a night-light that breathes
  // with him.
  SLEEP[NAME] = [0, 1, 2, 3].map((k) => P(TIP(1, 2), k % 2 ? HALF : DIM, { head: [0, 1], band: k % 2 ? 0 : 1, blink: 1,
    lamp: k % 2 ? lit(25, 3, 7) : null, fx: k % 2 ? ZZ(10, -6) : Z(10, -6), vfx: k === 3 ? [["dots", STAR, 3, 6]] : [], ms: 1400 }));

  // Approval: turned to you, the staff held out; the star beats amber like a lighthouse, waiting.
  const BANG_ = ["bang", 13, -7, AMBER];
  APPROVAL[NAME] = [
    P(SPF(...STANDF, -90), { dy: -1, fx: [BANG_], ms: 110 }),
    P(SPF(24, 16, -80), AMB, { vfx: [["ring", 26, 3, 4, 4, AMBER, true]], lamp: { x: 26, y: 3, r: 15, c: AMBER }, fx: [BANG_], glow: 1, ms: 360 }),
    P(SPF(24, 16, -80), DIM, { fx: [BANG_], ms: 300 }),
    P(SPF(24, 16, -80), AMB, { vfx: [["ring", 26, 3, 4, 4, AMBER, true]], lamp: { x: 26, y: 3, r: 15, c: AMBER }, fx: [BANG_], glow: 1, ms: 360 }),
    P(SPF(24, 16, -80), DIM, { blink: 1, fx: [BANG_], ms: 300 }),
  ];

  // Search: an astrolabe of light turns round his head, its rings tilting as he looks one way, then
  // the other.
  const ASTRO = (a, b, c) => [["ring", 12, 8, a, b, BLUE, true], ["ring", 12, 8, b + 1, a - 1, DEEPB, true], ["dots", STAR, 12 + a, 8, 12 - a, 8], ...(c ? [["dots", WHITE_, 12, 8 - (a - 1)]] : [])];
  SEARCH[NAME] = [
    { head: [-1, 0], recolor: { e: BLUE }, vfx: ASTRO(9, 2), ms: 240 },
    { head: [-1, 0], recolor: { e: BLUE }, vfx: ASTRO(8, 3, 1), ms: 240 },
    { head: [-1, 0], blink: 1, vfx: ASTRO(7, 4), ms: 120 },
    { recolor: { e: BLUE }, vfx: ASTRO(6, 5, 1), ms: 220 },
    { head: [1, 0], recolor: { e: BLUE }, vfx: ASTRO(7, 4), ms: 240 },
    { head: [1, 0], recolor: { e: BLUE }, vfx: ASTRO(8, 3, 1), ms: 240 },
    P(BRIGHT, { head: [1, 0], recolor: { e: WHITE_ }, vfx: [...ASTRO(9, 2), ...tw(22, 8, 2)], glow: 1, ms: 300 }),
    { ms: 300 },
  ];

  // Fail: the star slips out of the crescent, falls on his own head (bonk), and he sits down hard with
  // little stars going round; the star lies on the ground beside him, glowing dimly.
  const SAT = P(OUT, { sink: { by: 4, keep: "mMxXOW", carry: 0 } });
  const DIZZY = (k) => [["dizzy", 6 + (k ? 8 : 0), -3, BLUE], ["dizzy", 14 - (k ? 8 : 0), -1, STAR]];
  FAIL[NAME] = [
    P(DIM, { ms: 140 }),
    P(BRIGHT, { lamp: lit(25, 3, 14), ms: 80 }),
    P(OUT, { vfx: [["dots", BLUE, 23, -1, 24, -1, 23, 0, 24, 0]], ms: 110 }),
    P(OUT, { head: [1, -1], vfx: [["dots", BLUE, 17, -3, 18, -3, 17, -2, 18, -2]], ms: 110 }),
    P(OUT, { head: [1, -1], vfx: [["dots", BLUE, 11, -1, 12, -1, 11, 0, 12, 0]], ms: 100 }),
    P(OUT, { head: [0, 1], dy: 1, vfx: tw(10, 3, 4, BLUE), fx: [["bang", 13, -7, BLUE]], ms: 140 }),
    P(OUT, { head: [0, 1], vfx: [["dots", BLUE, 17, 5, 21, 18, 22, 30]], ms: 100 }),
    P(SAT, { vfx: [["dots", BLUE, 20, 34, 21, 34, 20, 33, 21, 33], ["puff", 6, 34, 1], ["puff", 16, 34, 1]], ms: 180 }),
    ...[0, 1, 0, 1].map((k) => P(SAT, { blink: 1, fx: DIZZY(k), vfx: [["dots", k ? DEEPB : BLUE, 20, 34, 21, 34, 20, 33, 21, 33]], ms: 220 })),
    ...DOWN(10, -3, P(SAT, { vfx: [["dots", DEEPB, 20, 34, 21, 34, 20, 33, 21, 33]] })),
  ];

  // Hello: turned to you, a bow so deep the cowl's tip flops forward; he lifts his free hand and a star
  // winks from the fingers, and the star on the tip winks back.
  const HI = (k) => P(SPF(...STANDF, -90), HANDL(2, 9 - k, 1));
  HELLO[NAME] = [
    P(HI(0), { ms: 160 }),
    P(HI(1), { vfx: tw(2, 6, 2, BLUE), ms: 160 }),
    P(HI(1), SHINE, { vfx: [["dots", STAR, 2, 3, 0, 6, 4, 6, 2, 8]], glow: 1, ms: 300 }),
    P(SPF(...STANDF, -90), TIP(2, 3), { head: [0, 2], ms: 420 }),
    P(SPF(...STANDF, -90), TIP(2, 3), { head: [0, 2], blink: 1, ms: 140 }),
    P(SPF(...STANDF, -90), TIP(1, 1), { head: [0, 1], ms: 140 }),
    P(SPF(...STANDF, -90), SHINE, { glow: 1, vfx: tw(12, 0, 1, STAR), ms: 260 }),
    P(SPF(...STANDF, -90), { ms: 400 }),
  ];

  // Props.
  const VIAL = { g: "#c4cede", B: BLUE, W: WHITE_, c: "#8a6a40" };
  const vial = (x, y) => pix(x, y, [".c.", "ggg", "gBg", "gWg", "ggg"], VIAL);
  const DISC = (x, y, turn) => [["ring", x, y, 4, 4, "#8a96ac", false], ["ring", x, y, 2, 2, NAVY, false],
    ["dots", STAR, ...(turn ? [x + 3, y - 1, x - 2, y + 2, x, y - 3, x + 1, y + 2] : [x + 2, y - 2, x - 3, y + 1, x - 1, y - 2, x + 2, y + 2])]];
  const SUN_ = (cover) => [
    ...pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: GOLD, S: "#f2d98a", W: WHITE_ }),
    ...(cover ? pix(-1, -7, cover < 2 ? [".nn", "nnn", "nnn", "nnn", ".nn"] : [".BBB.", "BnnnB", "BnnnB", "BnnnB", ".BBB."], { n: INK, B: BLUE }) : []),
  ];
  // A star chart unrolled in his hand, the lines drawn on it so far.
  const chart = (x, y, n) => [...pix(x, y, ["bpppppb", ".ppppp.", ".ppppp.", ".ppppp.", "bpppppb"], { b: "#6b4a2a", p: "#1c2554" }),
    ["dots", STAR, x + 1, y + 1, x + 3, y + 2, x + 5, y + 1, x + 2, y + 3, x + 4, y + 3],
    ...[[x + 1, y + 1, x + 3, y + 2], [x + 3, y + 2, x + 5, y + 1], [x + 3, y + 2, x + 2, y + 3], [x + 2, y + 3, x + 4, y + 3]].slice(0, n).map((l) => ["trail", ...l, DEEPB])];
  // A brass telescope on its tripod.
  const scope = (x, y, up) => pix(x, y, up
    ? ["......BB", ".....BBb", "....BBb.", "...BBb..", "..Bbb...", "...k....", "..k.k...", ".k...k..", "k.....k."]
    : ["........", "........", "BBBBBBb.", "bBBBBbb.", "..Bb....", "...k....", "..k.k...", ".k...k..", "k.....k."], { B: BRASS, b: "#7a5420", k: "#3a2a20" });

  UNIQUE[NAME] = {
    // Thinking: he looks up and stars come out one by one over him, then join into a figure.
    think: { loop: true, frames: [
      { head: [1, -1], ms: 400 },
      { head: [1, -1], vfx: sky([[16, -3]], []), ms: 380 },
      { head: [1, -1], vfx: sky([[16, -3], [19, -6]], []), ms: 380 },
      { head: [1, -1], vfx: sky([[16, -3], [19, -6], [23, -4]], []), ms: 380 },
      P(SHINE, { head: [1, -1], vfx: sky([[16, -3], [19, -6], [23, -4]], [[0, 1], [1, 2]], WHITE_, BLUE), glow: 1, ms: 600 }),
      { head: [1, -1], blink: 1, ms: 120 },
    ] },
    // Reading: a star wheel floats before him; he reads it and it turns a notch.
    read: { loop: true, frames: [
      { head: [1, 1], vfx: DISC(29, 11), ms: 700 },
      { head: [1, 2], vfx: DISC(29, 11), ms: 600 },
      { head: [1, 1], vfx: [...DISC(29, 11, 1), ["dots", WHITE_, 33, 10]], ms: 200 },
      { head: [1, 1], blink: 1, vfx: DISC(29, 11, 1), ms: 120 },
      { head: [1, 2], vfx: DISC(29, 11, 1), ms: 600 },
    ] },
    // Asking: a "?" of starlight with a small star circling it, the cowl's tip bending like a question.
    question: { loop: true, frames: [
      P(TIP(1, 0), { head: [1, 0], fx: [["ask", 11, -8, BLUE]], vfx: [["dots", STAR, 16, -6]], ms: 300 }),
      P(TIP(1, 0), { head: [1, 0], fx: [["ask", 11, -8, BLUE]], vfx: [["dots", STAR, 14, -3]], ms: 300 }),
      P(TIP(1, 0), { head: [1, 0], fx: [["ask", 11, -8, STAR]], vfx: [["dots", STAR, 9, -4]], blink: 1, ms: 120 }),
      P(TIP(1, 0), { head: [1, 0], fx: [["ask", 11, -8, BLUE]], vfx: [["dots", STAR, 10, -7]], ms: 300 }),
    ] },
    // Listening: the cowl's tip perks up like an ear; starlight streams in to him, and the robe's stars
    // blink in time.
    listen: { loop: true, frames: [
      P(TIP(0, -1), { head: [1, 0], vfx: [["dots", STAR, 30, 6, 33, 8]], ms: 240 }),
      P(TIP(0, -1), SHINE, { head: [1, 0], vfx: [["dots", STAR, 26, 7, 29, 9]], ms: 240 }),
      P(TIP(0, -1), { head: [1, 0], vfx: [["dots", BLUE, 21, 8, 24, 9]], ms: 240 }),
      P(TIP(0, -1), SHINE, { head: [1, 0], blink: 1, ms: 120 }),
      P(TIP(0, -1), { head: [1, 0], ms: 400 }),
    ] },
    // Speaking: turned to you, the words come out as little stars, drifting off the beak.
    speak: { loop: true, frames: [
      { fx: [["talk", 21, -4, STAR]], vfx: [["dots", BLUE, 15, 13]], ms: 180 },
      { band: 1, fx: [["talk", 21, -4, STAR]], vfx: [["dots", STAR, 18, 11], ["dots", BLUE, 15, 14]], ms: 160 },
      { fx: [["talk", 21, -4, BLUE]], vfx: [["dots", STAR, 21, 9, 18, 12]], ms: 180 },
      { blink: 1, vfx: [["dots", DEEPB, 24, 7]], ms: 110 }, { ms: 260 },
    ].map((f) => P(SPF(...STANDF, -90), f)) },
    // Dancing: a slow sway, the cowl's tip swinging the other way, the staff twirled; blue notes.
    dance: { loop: true, frames: [
      P(TIP(1, 0), { dx: -1, gear: [-1, 0], fx: [["note", 3, -4, BLUE]], ms: 240 }),
      { dy: -1, band: 1, vfx: [["dots", STAR, 25, -1]], fx: [["note", 3, -5, BLUE]], ms: 200 },
      P(TIP(-1, 0), { dx: 1, gear: [1, 0], fx: [["note", 19, -4, BLUE]], ms: 240 }),
      { dy: -1, band: 1, vfx: [["dots", STAR, 25, -1]], fx: [["note", 19, -5, BLUE]], ms: 200 },
    ] },
    // Swallowing (a dropped file): he drinks it down as a vial of starlight, head back; his eyes and
    // the star on his staff light up.
    swallow: { loop: false, frames: [
      P(HAND(19, 15), { vfx: vial(19, 11), ms: 260 }),
      P(HAND(17, 9), { head: [0, -1], vfx: vial(17, 5), ms: 200 }),
      P(HAND(17, 8), { head: [0, -1], band: 1, vfx: vial(17, 4), ms: 260 }),
      P(HAND(17, 9), BRIGHT, { head: [0, -1], recolor: { e: BLUE }, vfx: vial(17, 5), glow: 1, ms: 220 }),
      P(HAND(19, 15), { blink: 1, vfx: vial(19, 11), ms: 120 }), { recolor: { e: BLUE }, ms: 300 }, { ms: 300 },
    ] },
    // Preening: he smooths the ruff in his cowl, then shakes the stardust off his hood.
    preen: { loop: false, frames: [
      P(HAND(14, 12), { head: [-1, 1], ms: 300 }), P(HAND(13, 11), { head: [-1, 2], ms: 140 }), P(HAND(14, 12), { head: [-1, 2], ms: 140 }),
      { head: [-1, 1], ms: 200 },
      P(TIP(-1, 0), { dx: -1, vfx: [["dots", STAR, 3, 5, 8, 4, 13, 5]], ms: 120 }),
      P(TIP(1, 0), { dx: 1, vfx: [["dots", STAR, 2, 9, 9, 8, 14, 10]], ms: 120 }),
      { vfx: [["dots", DEEPB, 2, 14, 8, 13, 15, 14]], ms: 200 },
      { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Startled: he jumps, the cowl's tip shoots straight up and the star in the staff flares.
    startle: { loop: false, frames: [
      P(TIP(1, -2), BRIGHT, { dy: -3, fx: [["bang", 14, -6]], lamp: lit(25, 3, 16), glow: 1, ms: 120 }),
      P(TIP(1, -2), BRIGHT, { dy: -2, fx: [["bang", 14, -6]], glow: 1, ms: 120 }),
      P(TIP(1, -1), { fx: [["bang", 14, -6]], ms: 160 }),
      { fx: [["bang", 14, -6]], ms: 300 }, { blink: 1, ms: 110 }, { ms: 400 },
    ] },
    // Sun: a creature of the night, turned to you, he raises the staff and the moon slides over the
    // sun; in the eclipse he basks, eyes glowing.
    sun: { loop: true, frames: [
      P(SPF(...STANDF, -90), { head: [0, -1], vfx: SUN_(0), ms: 500 }),
      P(SPF(25, 15, -90), { head: [0, -1], vfx: SUN_(1), ms: 400 }),
      P(SPF(25, 15, -90), SHINE, { head: [0, -1], recolor: { e: BLUE }, vfx: SUN_(2), glow: 1, ms: 900 }),
      P(SPF(25, 15, -90), SHINE, { head: [0, -1], blink: 1, vfx: SUN_(2), ms: 700 }),
    ] },
    // Threat: the staff levelled at us, the face goes dark in the cowl and only the eyes burn; shards of
    // starlight crackle round the crescent, now red.
    threat: { loop: true, frames: [
      P(SP(23, 14, -40), WRATH, { lean: 1, recolor: { f: "#2a2440", h: "#3a3450" }, vfx: tw(...orb(23, 14, -40), 3, RAGE), glow: 1, ms: 420 }),
      P(SP(23, 14, -40), WRATH, { lean: 1, dx: 1, recolor: { f: "#2a2440", h: "#3a3450" }, fx: [["vein", 19, -5, RAGE]], vfx: [["dots", STAR, 37, 2, 33, 0, 37, 8]], glow: 1, ms: 90 }),
      P(SP(23, 14, -40), WRATH, { lean: 1, dx: -1, recolor: { f: "#2a2440", h: "#3a3450" }, fx: [["vein", 19, -5, RAGE]], vfx: [["dots", RAGE, 38, 4, 34, -1, 32, 8]], glow: 1, ms: 90 }),
      P(SP(23, 14, -40), WRATH, { lean: 1, recolor: { f: "#2a2440", h: "#3a3450" }, glow: 1, ms: 300 }),
    ] },
    // Gaping: a shooting star crosses the sky and he follows it with his head up, struck.
    gape: { loop: true, frames: [
      { head: [-1, -1], lean: -1, vfx: [["trail", -2, -6, 6, -4, STAR], ["dots", WHITE_, 6, -4]], ms: 160 },
      { head: [0, -1], lean: -1, vfx: [["trail", 4, -5, 16, -2, STAR], ["dots", WHITE_, 16, -2]], ms: 160 },
      { head: [1, -1], lean: -1, vfx: [["trail", 14, -3, 26, 0, STAR], ["dots", WHITE_, 26, 0]], ms: 160 },
      { head: [1, -1], lean: -1, vfx: [["trail", 24, -1, 31, 1, DEEPB]], ms: 200 },
      { head: [1, -1], lean: -1, blink: 1, ms: 120 }, { head: [1, -1], lean: -1, ms: 500 }, { ms: 400 },
    ] },
    // Flying (the take-off; the change into his bird is shared): the robe's stars light and he floats
    // up on them.
    fly: { loop: true, frames: [
      P(SHINE, { vfx: [["ring", 11, 35, 8, 1, BLUE, true]], glow: 1, ms: 200 }),
      P(SHINE, { dy: -3, vfx: [["ring", 11, 35, 7, 1, DEEPB, true], ["dots", STAR, 4, 33, 18, 32]], glow: 1, ms: 220 }),
      P(SHINE, { dy: -6, vfx: [["dots", STAR, 3, 31, 19, 30, 11, 34]], glow: 1, ms: 300 }),
      P(SHINE, { dy: -7, vfx: [["dots", BLUE, 6, 33, 16, 32]], glow: 1, ms: 300 }),
      { dy: -4, ms: 200 }, { dy: -1, ms: 160 }, { band: 1, ms: 200 }, { ms: 500 },
    ] },
    // Editing: he redraws a constellation with the staff's tip, line by line, and it glows when done.
    edit: { loop: true, cw: AW, frames: (() => {
      const C = [[34, 2], [38, 7], [35, 11], [40, 14]];
      return [[1, 26, 12, -55], [2, 27, 13, -40], [3, 26, 14, -30], [3, 27, 15, -20]].map(([n, hx, hy, a], i) => P(SP(hx, hy, a), {
        head: [1, 0], vfx: [...sky(C, [[0, 1], [1, 2], [2, 3]].slice(0, n)), ["dots", WHITE_, ...C[Math.min(n, 3)]]], ms: 220 }))
        .concat([P(SP(26, 14, -30), BRIGHT, { head: [1, 0], vfx: sky(C, [[0, 1], [1, 2], [2, 3]], WHITE_, BLUE), glow: 1, ms: 300 }),
          P(SP(25, 16, -90), { head: [1, 0], blink: 1, vfx: [["dots", DEEPB, ...C.flat()]], ms: 220 })]);
    })() },
    // Planning: he joins the stars into a constellation with his free hand, point by point, the last one
    // brightest.
    plan: { loop: true, frames: (() => {
      const ST = [[12, -2], [17, -5], [22, -3], [27, -6], [31, -2]];
      return [1, 2, 3, 4, 5, 5].map((n, k) => P(HAND(ST[n - 1][0] - 2, ST[n - 1][1] + 7, 1), {
        head: [1, -1], vfx: [...ST.slice(1, n).map(([x, y], i) => ["trail", ST[i][0], ST[i][1], x, y, DEEPB]), ["dots", STAR, ...ST.slice(0, n).flat()], ...(k === 5 ? [wisp(31, -2, 1)] : [])],
        blink: k === 5 ? 1 : 0, ms: k === 4 ? 420 : 240 }));
    })() },
    // A helper sent: a little star comes out of the crescent and drifts away on its errand.
    subagent: { loop: true, frames: [
      P(BRIGHT, { glow: 1, lamp: lit(25, 3, 10), ms: 220 }),
      { vfx: [wisp(27, 6, 0)], ms: 140 },
      { vfx: [wisp(29, 10, 1)], ms: 140 },
      { head: [1, 0], vfx: [wisp(31, 14, 0), ["dots", DEEPB, 28, 9]], ms: 140 },
      { head: [1, 1], vfx: [wisp(33, 18, 1), ["dots", DEEPB, 30, 13]], ms: 140 },
      { head: [1, 1], vfx: [["dots", DEEPB, 32, 17]], ms: 300 },
    ] },
    // The web: a beam of starlight up from the crescent; far away, a star blinks back.
    web: { loop: true, frames: [
      P(BRIGHT, { gear: [0, -1], glow: 1, ms: 200 }),
      { gear: [0, -1], vfx: [["trail", 25, 0, 25, -8, BLUE]], lamp: lit(25, -3, 8), ms: 140 },
      { gear: [0, -1], vfx: [["trail", 25, 0, 25, -8, STAR], ["trail", 26, 0, 26, -8, DEEPB]], ms: 140 },
      { head: [1, -1], ms: 260 },
      { head: [1, -1], vfx: [wisp(33, -5, 0)], ms: 160 },
      { head: [1, -1], vfx: [wisp(33, -5, 1)], fx: [["star", 30, -8, STAR]], recolor: { e: STAR }, ms: 360 },
      { blink: 1, ms: 200 },
    ] },

    // Context nearly full: turned to you, the night sky piles onto his cowl, star on star, until the
    // tip bends under it and he sags; a drop of sweat.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => P(SPF(...STANDF, -90), n > 1 ? TIP(1, n - 1) : {}, {
      vfx: [["dots", STAR, ...[[12, -2], [15, -3], [10, -4], [17, -5], [13, -6], [19, -2], [8, -1], [15, -7]].slice(0, 2 + n * 2).flat()], ...(n > 1 ? [["dots", SWEAT, 20, 6]] : [])],
      head: [0, n > 1 ? 1 : 0], ...(n > 1 ? { sink: { by: n - 1, above: 33 }, band: 1 } : {}), ms: n === 3 ? 520 : 380 })) },
    // A tool failed and the job goes on: looking up at the sky, he catches his foot on the hem, lurches,
    // steadies on the staff, and looks up again.
    stumble: { loop: false, frames: [
      { head: [1, -1], legs: [{ rows: [34, 35], cols: [9, 15], dx: 1 }], ms: 140 },
      P(SP(26, 16, -95), { lean: 2, head: [2, 1], fx: [["bang", 13, -7]], vfx: [["puff", 15, 34, 1], ["dots", STAR, 12, 6]], ms: 120 }),
      P(SP(26, 16, -92), TIP(1, 1), { lean: 1, head: [1, 1], ms: 220 }),
      P(REST, { head: [1, 1], blink: 1, ms: 160 }), { head: [1, -1], ms: 400 },
    ] },
    // Before he sleeps: a long yawn, the staff leaned on, the star dimming, the moon coming up.
    yawn: { loop: false, frames: [
      { ms: 160 },
      P(TIP(-1, 0), { head: [0, -1], lean: -1, blink: 1, vfx: [["dots", INK, 17, 9, 18, 9]], ms: 600 }),
      P(TIP(-1, 0), HALF, { head: [0, -1], lean: -1, blink: 1, vfx: moon(31, 0, 3), ms: 300 }),
      P(HALF, { blink: 1, head: [0, 1], vfx: moon(31, 0, 4), ms: 300 }),
      P(TIP(1, 2), DIM, { head: [0, 1], band: 1, blink: 1, vfx: moon(31, 0, 4), ms: 900 }),
    ] },
    // The user stopped him: turned to you, he grounds the staff and closes his hand over the star; the
    // light goes out between his fingers.
    stopped: { loop: false, frames: [
      P(SPF(...STANDF, -90), HANDL(23, 7), { ms: 200 }),
      P(SPF(...STANDF, -90), HANDL(24, 5), BRIGHT, { glow: 1, vfx: [["dots", BLUE, 23, 3, 27, 4]], ms: 160 }),
      P(SPF(...STANDF, -90), HANDL(25, 5), OUT, { gear: [0, 1], fx: [["bang", 13, -7, BLUE]], ms: 400 }),
      P(SPF(...STANDF, -90), OUT, { head: [0, 1], ms: 600 }),
      P(SPF(...STANDF, -90), { ms: 700 }),
    ] },
    // Out of turns until the plan resets: the moon is his clock. It goes round its phases over him, and
    // he watches it, patient, the star dim.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 3, 2, 1].map((k, i) => P(i > 3 ? HALF : {}, {
      head: [1, -1], blink: i === 7 ? 1 : 0, vfx: moon(16, -7, k), ms: 420 })) },
    // The checks passed: turned to you, the staff up; the stars on his robe go up like fireworks.
    celebrate: { loop: false, frames: [
      P(SPF(...STANDF, -90), { ms: 120 }),
      P(SPF(25, 14, -90), BRIGHT, HIDE, { dy: -1, vfx: [["dots", STAR, 9, 18, 20, 18, 6, 22, 23, 22]], glow: 1, ms: 160 }),
      P(SPF(25, 13, -90), BRIGHT, HIDE, { head: [0, -1], blink: 1, vfx: [...tw(8, -3, 4, BLUE), ["dots", STAR, 22, 2, 5, 6]], glow: 1, fx: [["note", 26, -5, BLUE]], ms: 200 }),
      P(SPF(25, 13, -90), BRIGHT, HIDE, { head: [0, -1], blink: 1, vfx: [...tw(8, -3, 3, DEEPB), ...tw(21, -6, 4, STAR), ...tw(28, -2, 2, BLUE)], glow: 1, fx: [["note", 3, -8, STAR]], ms: 220 }),
      P(SPF(25, 14, -90), SHINE, { vfx: [...tw(21, -6, 2, DEEPB), ["dots", STAR, 6, 2, 24, 0, 14, -8]], fx: [["star", 15, -8, GREEN]], ms: 260 }),
      P(SPF(...STANDF, -90), { ms: 400 }),
    ] },
    // The checks failed: sirens. He pulls the cowl down over his face, the star goes out, the robe's
    // stars go dark: just a patch of night sky by the wall.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(OUT, HIDE, TIP(1, 2), { head: [0, 2], blink: 1,
      recolor: { f: "#1a2456", h: "#1a2456", P: "#1a2456", k: "#0c1030", K: "#0c1030", G: "#1a2456", g: "#1a2456", T: "#2a3a80", t: "#2a3a80" },
      fx: k ? [] : [["bang", 13, -8, SIREN]], vfx: [["dots", k % 2 ? SIREN : COP, 0, 2, 1, 2, 0, 3, 1, 3], ["dots", k % 2 ? COP : SIREN, 28, 2, 29, 2, 28, 3, 29, 3]], ms: 200 })) },
    // An answer about to run out of time: turned to you, the star beats amber and the moon sinks fast
    // behind him.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => P(SPF(...STANDF, -90), k % 2 ? AMB : {}, {
      vfx: [...moon(-1, -6 + k * 2, 4), ...(k % 2 ? [["dots", SWEAT, 20, 6]] : [])], fx: [B(13, -8)], glow: k % 2, ms: 200 })) },
    // His crew at work beside him: the owl at the telescope, then the mouse at the orrery, then the cat.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  // His observatory: an owl on a stool at the telescope (it looks, then turns to him); a mouse cranking
  // a little orrery whose planets go round; a cat on a cushion following a comet across the sky.
  function crewClip(n) {
    // The owl: ear tufts, round yellow eyes (shut while it looks through the telescope), on a stool.
    const OWL = { o: "#5a4430", O: "#8a6a48", w: "#c8a878", e: "#ffd25a", k: "#1a120c", y: "#d8a050", s: "#4a3420" };
    const owl = (x, f) => pix(x, 21, [
      "o....o", "oOOOOo", f % 4 < 2 ? "OkkOkk" : "OekOek", "OOyyOO", "oOwwOo", "oOwwOo", ".oOOo.", "..kk..", "ssssss", ".s..s.", ".s..s.", ".s..s.", "s....s", "s....s"], OWL);
    const MOUSE = { m: "#8a8494", M: "#b8b4c4", p: "#e8a0a8", k: "#1a1214" };
    const mouse = (x, f) => pix(x, 31, f % 2 ? [".pm..", "mMMm.", ".mMMk", "m.m.."] : [".pm..", "mMMmk", ".mMM.", ".m.m."], MOUSE);
    const orrery = (cx, f) => [["ring", cx, 26, 5, 2, BRASS, false], ["dots", "#f2d98a", cx, 26], ["dots", "#7a5420", cx, 28, cx, 29, cx, 30, cx - 2, 31, cx + 2, 31],
      ["dots", BLUE, ...ring(cx, 26, 5, 2, 1, f * 0.8)[0]], ["dots", "#e8463c", ...ring(cx, 26, 3, 1, 1, -f * 1.3)[0]]];
    const CAT = { c: "#24222e", C: "#3a3846", e: GREEN, q: "#6a4494", Q: "#8a64b4" };
    const cat = (x, f) => pix(x, 27, ["c...c..", "cCCCc..", f % 4 < 2 ? "cecec.." : "ccecec.", ".cCCc.c", ".cCCCcc", "qQQQQQq", ".qqqqq."], CAT);
    const comet = (f) => [["trail", 56 - f * 2, -4 + f, 60 - f * 2, -6 + f, DEEPB], ["dots", WHITE_, 56 - f * 2, -4 + f]];
    return { loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => P(f % 4 === 1 ? BRIGHT : {}, {
      head: [1, f >= 5 ? 0 : -1], blink: f === 3 ? 1 : 0,
      vfx: [...scope(37, 21, f % 4 < 2), ...owl(31, f),
        ...(n >= 2 ? [...orrery(48, f), ...mouse(52, f)] : []),
        ...(n === 3 ? [...cat(56, f), ...comet(f)] : [])],
      fx: n === 3 && f === 6 ? [["note", 58, 20, STAR]] : [], ms: 240 })) };
  }
}
