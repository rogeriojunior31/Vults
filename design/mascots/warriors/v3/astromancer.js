// The Vesper Astromancer: the sixth warrior and the third who casts. His gift is the night sky: the star
// in his staff's crescent, the stars sewn on his robe (they come loose and fly), the pointed cowl with a
// star at its tip. Everything of his is in this one block, so his names never meet another warrior's.
{
  const NAME = "Vesper Astromancer";
  const STAR = "#cfe4ff", BLUE = "#7cc4ff", DEEPB = "#3a6ad0", NAVY = "#1c2554", WHITE_ = "#ffffff";
  // The staff and the hand that holds it; held in a pose, it turns whole (the star with it).
  const STAFF = { chars: "mOWxn", cols: [22, 29] };
  const A = (hx, hy, ang) => held([18, 15], "nightD", hx, hy, ang, "leather");
  const UP = { drop: STAFF, draw: A(24.5, 12, -90) };
  // Where the star sits when the staff is held at (hx, hy) pointing at `ang`.
  const orb = (hx, hy, ang) => [Math.round(hx - 0.5 + 13 * Math.cos(R2(ang))), Math.round(hy + 13 * Math.sin(R2(ang)))];
  const lit = (x, y, r = 12) => ({ x, y, r, c: BLUE });
  // His own sparkle: a star of rays in his blue, the tips pale, the heart white (no warm tips).
  const tw = (x, y, r, c = BLUE) => [["dots", c, ...[1, 2, 3, 4].slice(0, Math.max(1, r - 1)).flatMap((d) => [x + d, y, x - d, y, x, y + d, x, y - d])],
    ["dots", STAR, x + r, y, x - r, y, x, y + r, x, y - r, ...(r > 2 ? [x + r - 1, y - r + 1, x - r + 1, y - r + 1, x + r - 1, y + r - 1, x - r + 1, y + r - 1] : [])], ["dots", WHITE_, x, y]];
  // The robe's stars, as drawn (S cells below the waist): they leave and come back.
  const ROBE = [[10, 23], [15, 25], [5, 27], [12, 30]];
  const HIDE_STARS = { S: "#33357a" };
  // The cowl's tip and its star: it flops, perks and droops on its own.
  const TIP = (dx, dy) => ({ chars: "cS", rows: [0, 3], dx, dy });
  // A constellation: its stars, and the lines between them drawn so far.
  const sky = (pts, lines, c = STAR, lc = DEEPB) => [
    ...lines.map(([i, j]) => ["trail", pts[i][0], pts[i][1], pts[j][0], pts[j][1], lc]),
    ["dots", c, ...pts.flat()],
  ];
  const ring = (cx, cy, rx, ry, n, phase) => Array.from({ length: n }, (_, k) => {
    const a = phase + (k / n) * Math.PI * 2;
    return [Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry)];
  });

  WEAPONS[NAME] = { name: "staff", chars: "mOWx", cols: [22, 29], pivot: [25.5, 16], angle: -90 };

  ANIM[NAME] = {
    head: { chars: "cgfePkS", rows: [0, 10] }, eyes: { chars: "e", to: "f" }, glow: { e: BLUE, S: WHITE_ }, top: [11, -7],
    gear: { chars: "mOWxn", rows: [0, 35], cols: [22, 29] },
    // Taps the staff on the ground: the star flares and a ring of light runs out.
    work: [
      { ms: 240 }, { gear: [0, -1], ms: 140 },
      { recolor: { O: WHITE_ }, vfx: [["ring", 25, 35, 4, 1, BLUE, true]], lamp: lit(25, 3, 15), ms: 160 },
      { vfx: [["ring", 25, 35, 7, 1, DEEPB, true]], ms: 160 }, { ms: 300 },
    ],
  };

  // Starfall: he lifts the staff, draws a constellation in the sky star by star, points, and calls one
  // star down: it falls burning blue and bursts on the ground far off.
  const C5 = [[32, 4], [38, 0], [45, 3], [51, -1], [56, 4]];
  const C5L = [[0, 1], [1, 2], [2, 3], [3, 4]];
  const fall = (x0, y0, x1, y1) => [["trail", x0, y0, x1, y1, BLUE], ["trail", x0 + 1, y0 - 2, x1 + 1, y1 - 2, DEEPB], ...tw(x1, y1, 2, BLUE)];
  ACTIONS[NAME] = [
    { ...UP, recolor: { O: WHITE_ }, vfx: [["ring", 24, -1, 3, 3, BLUE, true]], lamp: lit(24, -1, 13), ms: 220 },
    { ...UP, vfx: [["trail", 25, -1, 32, 4, BLUE], ...sky(C5.slice(0, 1), [])], lamp: lit(24, -1), ms: 130 },
    { ...UP, vfx: [["trail", 25, -1, 38, 0, BLUE], ...sky(C5.slice(0, 2), [[0, 1]])], lamp: lit(24, -1), ms: 130 },
    { ...UP, vfx: [["trail", 25, -1, 45, 3, BLUE], ...sky(C5.slice(0, 4), C5L.slice(0, 3))], lamp: lit(24, -1), ms: 150 },
    { drop: STAFF, draw: A(25.5, 14, -60), lean: 1, vfx: sky(C5, C5L, WHITE_, BLUE), recolor: { S: WHITE_ }, glow: 1, lamp: lit(34, 5, 10), ms: 200 },
    { drop: STAFF, draw: A(25.5, 14, -60), lean: 1, vfx: [...sky(C5, C5L, STAR), ...fall(52, -6, 50, 14)], glow: 1, lamp: null, ms: 70 },
    { drop: STAFF, draw: A(25.5, 14, -60), lean: 1, vfx: [...sky(C5, [], STAR), ...fall(50, 8, 48, 31)], lamp: null, ms: 70 },
    { drop: STAFF, draw: A(25.5, 14, -60), vfx: [...tw(48, 32, 6, BLUE), ["ring", 48, 35, 6, 1, STAR, false], ["dots", DEEPB, 32, 4, 45, 3, 56, 4]], lamp: null, ms: 110 },
    { vfx: [["ring", 48, 35, 11, 2, DEEPB, true], ["dots", STAR, 42, 28, 54, 27, 45, 24, 51, 23]], lamp: null, ms: 170 },
    { vfx: [["dots", DEEPB, 41, 32, 55, 31, 46, 29, 50, 28]], lamp: null, ms: 220 },
    { ms: 380 },
  ];

  RUN[NAME] = {
    back: { rows: [34, 35], cols: [3, 8] }, front: { rows: [34, 35], cols: [9, 15] }, hem: [29, 33], top: 22, dust: [5, 13],
    // The robe gathered up, the staff carried forward like a lantern.
    extra: { drop: STAFF, draw: A(24.5, 15, -70), lamp: null },
  };

  // Done: the stars on his robe come loose, circle him, rise into a crown over his cowl, flash, and
  // fall back into the cloth.
  const crown = [[5, -3], [9, -6], [14, -7], [19, -6], [23, -3]];
  DONE[NAME] = [
    { ...UP, glow: 1, ms: 180 },
    { ...UP, recolor: { S: WHITE_ }, vfx: [["dots", BLUE, ...ROBE.flatMap(([x, y]) => [x - 1, y, x + 1, y])]], glow: 1, ms: 140 },
    { ...UP, recolor: HIDE_STARS, vfx: [["dots", STAR, 10, 19, 16, 21, 4, 23, 13, 26]], ms: 110 },
    { ...UP, recolor: HIDE_STARS, vfx: [["dots", STAR, 7, 13, 19, 14, 2, 17, 15, 19]], ms: 110 },
    ...[0, 0.5, 1].map((p) => ({ ...UP, recolor: HIDE_STARS, vfx: [["ring", 13, 13, 14, 5, NAVY, true], ["dots", STAR, ...ring(13, 13, 14, 5, 4, p).flat()]], glow: 1, ms: 140 })),
    { ...UP, recolor: HIDE_STARS, vfx: sky(crown, [[0, 1], [1, 2], [2, 3], [3, 4]], STAR, DEEPB), glow: 1, ms: 260 },
    { ...UP, recolor: HIDE_STARS, vfx: [...sky(crown, [[0, 1], [1, 2], [2, 3], [3, 4]], WHITE_, BLUE), ...tw(14, -7, 2, BLUE)], glow: 1, lamp: lit(14, -4, 16), ms: 160 },
    { ...UP, recolor: HIDE_STARS, vfx: [["dots", STAR, 6, 8, 10, 12, 18, 13, 22, 9]], ms: 140 },
    { recolor: { S: WHITE_ }, vfx: [["dots", BLUE, ...ROBE.flatMap(([x, y]) => [x, y - 2])]], glow: 1, ms: 200 },
    { ms: 500 },
  ];

  // Idle: a mote of starlight slips out of the crescent and circles the star; he watches it go round,
  // then flicks it and it pops into sparkles.
  const MOTE = [[29, 3], [28, 0], [25, -1], [22, 0], [21, 3], [22, 6], [25, 7], [28, 6]];
  IDLE[NAME] = idleOf([
    ...MOTE.map(([x, y], i) => ({ head: [1, i < 4 ? -1 : 0], vfx: [["dots", STAR, x, y]], ms: 150 })),
    { head: [1, -1], blink: 1, vfx: [["dots", STAR, 29, 3]], ms: 120 },
    { head: [1, -1], recolor: { O: WHITE_ }, vfx: [...tw(29, 2, 2, BLUE)], lamp: lit(26, 3, 15), glow: 1, ms: 160 },
    { head: [1, 0], vfx: [["dots", STAR, 30, -1, 32, 3, 31, 6]], ms: 220 },
  ]);

  // Sleep: the cowl slumps over his eyes, the tip droops, the star in the staff dims to a night-light
  // that breathes with him.
  const DIM = { O: "#2a4a7a", W: "#5a7ab0" }, HALF = { O: "#4a7ab8", W: "#9ac4f0" };
  const ZB = (x, y) => ["zs", x, y, BLUE], ZZB = (x, y) => ["z", x, y, STAR];
  SLEEP[NAME] = [
    { head: [0, 1], lift: TIP(1, 2), band: 1, blink: 1, recolor: DIM, lamp: null, fx: [ZB(17, -3)], ms: 1400 },
    { head: [0, 1], lift: TIP(1, 2), blink: 1, recolor: HALF, lamp: lit(25, 3, 7), fx: [ZB(17, -3), ZZB(20, -8)], ms: 1400 },
    { head: [0, 1], lift: TIP(1, 2), band: 1, blink: 1, recolor: DIM, lamp: null, fx: [ZB(17, -3)], ms: 1400 },
    { head: [0, 1], lift: TIP(1, 2), blink: 1, recolor: HALF, lamp: lit(25, 3, 7), fx: [ZB(17, -3), ZZB(20, -8)], vfx: [["dots", STAR, 3, 6]], ms: 1400 },
  ];

  // Approval: he holds the staff out to us and the star blinks like a lighthouse, waiting.
  const BANG_ = ["bang", 12, -7];
  APPROVAL[NAME] = [
    { dy: -1, fx: [BANG_], ms: 110 },
    { gear: [1, -1], lean: 1, recolor: { O: WHITE_ }, vfx: [["ring", 26, 2, 4, 4, BLUE, true]], lamp: lit(26, 2, 15), fx: [BANG_], glow: 1, ms: 360 },
    { gear: [1, -1], lean: 1, recolor: DIM, lamp: null, fx: [BANG_], ms: 300 },
    { gear: [1, -1], lean: 1, recolor: { O: WHITE_ }, vfx: [["ring", 26, 2, 4, 4, BLUE, true]], lamp: lit(26, 2, 15), fx: [BANG_], glow: 1, ms: 360 },
    { gear: [1, -1], lean: 1, recolor: DIM, lamp: null, fx: [BANG_], ms: 300 },
    { gear: [1, -1], lean: 1, blink: 1, fx: [BANG_], ms: 120 },
  ];

  // Search: an astrolabe of light turns round his head, its rings tilting as he looks one way, then the other.
  const ASTRO = (a, b, c) => [["ring", 12, 8, a, b, BLUE, true], ["ring", 12, 8, b + 1, a - 1, DEEPB, true], ["dots", STAR, 12 + a, 8, 12 - a, 8], ...(c ? [["dots", WHITE_, 12, 8 - (a - 1)]] : [])];
  SEARCH[NAME] = [
    { head: [-1, 0], recolor: { e: BLUE }, vfx: ASTRO(9, 2), ms: 240 },
    { head: [-1, 0], recolor: { e: BLUE }, vfx: ASTRO(8, 3, 1), ms: 240 },
    { head: [-1, 0], blink: 1, vfx: ASTRO(7, 4), ms: 120 },
    { recolor: { e: BLUE }, vfx: ASTRO(6, 5, 1), ms: 220 },
    { head: [1, 0], recolor: { e: BLUE }, vfx: ASTRO(7, 4), ms: 240 },
    { head: [1, 0], recolor: { e: BLUE }, vfx: ASTRO(8, 3, 1), ms: 240 },
    { head: [1, 0], recolor: { e: BLUE }, vfx: ASTRO(9, 2), ms: 240 },
    { ms: 300 },
  ];

  // Fail: the star slips out of the crescent, falls on his own head (bonk), and he sits down hard with
  // little stars going round; the star lies on the ground, glowing dimly.
  const OFF = { recolor: { O: "#141a3a", W: "#1c2554" }, lamp: null }; // the crescent left empty
  const SAT = { ...OFF, sink: { by: 4, keep: "mxOW", carry: 0 } }; // the staff stays planted beside him
  const DIZZY = (k) => [["dizzy", 7 + (k ? 8 : 0), -3, BLUE], ["dizzy", 15 - (k ? 8 : 0), -1, STAR]];
  FAIL[NAME] = [
    { recolor: DIM, lamp: null, ms: 140 },
    { recolor: { O: WHITE_ }, lamp: lit(25, 3, 14), ms: 80 },
    { ...OFF, vfx: [["dots", BLUE, 23, -1, 24, -1, 23, 0, 24, 0]], ms: 110 },
    { ...OFF, head: [1, -1], vfx: [["dots", BLUE, 18, -3, 19, -3, 18, -2, 19, -2]], ms: 110 },
    { ...OFF, head: [1, -1], vfx: [["dots", BLUE, 13, -1, 14, -1, 13, 0, 14, 0]], ms: 100 },
    { ...OFF, head: [0, 1], dy: 1, vfx: [...tw(11, 3, 4, BLUE)], fx: [["bang", 14, -7, BLUE]], ms: 140 },
    { ...OFF, head: [0, 1], vfx: [["dots", BLUE, 17, 5, 22, 18, 24, 30]], ms: 100 },
    { ...SAT, vfx: [["dots", BLUE, 21, 34, 22, 34, 21, 33, 22, 33], ["puff", 6, 34, 1], ["puff", 18, 34, 1]], ms: 180 },
    ...[0, 1, 0, 1].map((k) => ({ ...SAT, blink: 1, fx: DIZZY(k), vfx: [["dots", k ? DEEPB : BLUE, 21, 34, 22, 34, 21, 33, 22, 33]], ms: 220 })),
    ...DOWN(11, -3, { ...SAT, vfx: [["dots", DEEPB, 21, 34, 22, 34, 21, 33, 22, 33]] }),
  ];

  // Hello: a bow so deep the cowl's tip flops forward; he lifts his free hand and a star winks from
  // the fingers, and the star on the tip winks back.
  const WAVE = { drop: { chars: "an", cols: [1, 5], rows: [14, 22] }, draw: [["arm", 3, 14, 0, 9, "nightD"], ["hand", -1, 8, "leather"]] };
  HELLO[NAME] = [
    { ...WAVE, ms: 160 },
    { ...WAVE, vfx: [...tw(-1, 6, 2, BLUE)], ms: 160 },
    { ...WAVE, vfx: [["dots", STAR, -1, 4, -3, 6, 1, 6, -1, 8]], recolor: { S: WHITE_ }, glow: 1, ms: 300 },
    { head: [0, 2], lift: TIP(3, 2), ms: 420 },
    { head: [0, 2], lift: TIP(3, 2), blink: 1, ms: 140 },
    { head: [0, 1], lift: TIP(1, 1), ms: 140 },
    { recolor: { S: WHITE_ }, glow: 1, vfx: [...tw(2, 0, 1, STAR)], ms: 260 },
    { ms: 400 },
  ];

  // The rest of the island's clips, each his own.
  const VIAL = { g: "#c4cede", B: BLUE, W: WHITE_, c: "#8a6a40" };
  const vial = (x, y) => pix(x, y, [".c.", "ggg", "gBg", "gWg", "ggg"], VIAL);
  const DISC = (x, y, turn) => [["ring", x, y, 4, 4, "#8a96ac", false], ["ring", x, y, 2, 2, NAVY, false],
    ["dots", STAR, ...(turn ? [x + 3, y - 1, x - 2, y + 2, x, y - 3, x + 1, y + 2] : [x + 2, y - 2, x - 3, y + 1, x - 1, y - 2, x + 2, y + 2])]];
  const SUN_ = (cover) => [
    ...pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" }),
    ...(cover ? pix(-1 + (0), -7, cover < 2 ? [".nn", "nnn", "nnn", "nnn", ".nn"] : [".BBB.", "BnnnB", "BnnnB", "BnnnB", ".BBB."], { n: "#0c0e1c", B: BLUE }) : []),
  ];
  UNIQUE[NAME] = {
    // Thinking: he looks up and stars come out one by one over him, then join into a figure.
    think: { loop: true, frames: [
      { head: [1, -1], ms: 400 },
      { head: [1, -1], vfx: sky([[16, -3]], []), ms: 380 },
      { head: [1, -1], vfx: sky([[16, -3], [19, -6]], []), ms: 380 },
      { head: [1, -1], vfx: sky([[16, -3], [19, -6], [23, -4]], []), ms: 380 },
      { head: [1, -1], vfx: sky([[16, -3], [19, -6], [23, -4]], [[0, 1], [1, 2]], WHITE_, BLUE), recolor: { S: WHITE_ }, glow: 1, ms: 600 },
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
      { head: [1, 0], lift: TIP(1, 0), fx: [["ask", 11, -8, BLUE]], vfx: [["dots", STAR, 16, -6]], ms: 300 },
      { head: [1, 0], lift: TIP(1, 0), fx: [["ask", 11, -8, BLUE]], vfx: [["dots", STAR, 14, -3]], ms: 300 },
      { head: [1, 0], lift: TIP(1, 0), fx: [["ask", 11, -8, STAR]], vfx: [["dots", STAR, 9, -4]], blink: 1, ms: 120 },
      { head: [1, 0], lift: TIP(1, 0), fx: [["ask", 11, -8, BLUE]], vfx: [["dots", STAR, 10, -7]], ms: 300 },
    ] },
    // Listening: the cowl's tip perks up like an ear; starlight streams in to him, and the robe's stars
    // blink in time.
    listen: { loop: true, frames: [
      { head: [1, 0], lift: TIP(0, -1), vfx: [["dots", STAR, 30, 6, 33, 8]], ms: 240 },
      { head: [1, 0], lift: TIP(0, -1), vfx: [["dots", STAR, 26, 7, 29, 9]], recolor: { S: WHITE_ }, ms: 240 },
      { head: [1, 0], lift: TIP(0, -1), vfx: [["dots", BLUE, 22, 8, 25, 9]], ms: 240 },
      { head: [1, 0], lift: TIP(0, -1), blink: 1, recolor: { S: WHITE_ }, ms: 120 },
      { head: [1, 0], lift: TIP(0, -1), ms: 400 },
    ] },
    // Speaking: the words come out as little stars, drifting off the beak.
    speak: { loop: true, frames: [
      { fx: [["talk", 19, -4, STAR]], vfx: [["dots", BLUE, 19, 9]], ms: 180 },
      { band: 1, fx: [["talk", 19, -4, STAR]], vfx: [["dots", STAR, 21, 8], ["dots", BLUE, 19, 10]], ms: 160 },
      { fx: [["talk", 19, -4, BLUE]], vfx: [["dots", STAR, 24, 7, 21, 9]], ms: 180 },
      { blink: 1, vfx: [["dots", DEEPB, 27, 6]], ms: 110 }, { ms: 260 },
    ] },
    // Dancing: a slow sway, the cowl's tip swinging the other way, the staff twirled; blue notes.
    dance: { loop: true, frames: [
      { dx: -1, lift: TIP(1, 0), gear: [-1, 0], fx: [["note", 3, -4, BLUE]], ms: 240 },
      { dy: -1, band: 1, vfx: [["dots", STAR, 25, -1]], fx: [["note", 3, -5, BLUE]], ms: 200 },
      { dx: 1, lift: TIP(-1, 0), gear: [1, 0], fx: [["note", 19, -4, BLUE]], ms: 240 },
      { dy: -1, band: 1, vfx: [["dots", STAR, 25, -1]], fx: [["note", 19, -5, BLUE]], ms: 200 },
    ] },
    // Swallowing: he drinks a vial of starlight, head back; his eyes and the star on his staff light up.
    swallow: { loop: false, frames: [
      { vfx: vial(19, 12), ms: 260 },
      { head: [0, -1], vfx: vial(17, 5), ms: 200 },
      { head: [0, -1], band: 1, vfx: vial(17, 4), ms: 260 },
      { head: [0, -1], vfx: vial(17, 5), recolor: { e: BLUE, O: WHITE_ }, glow: 1, ms: 220 },
      { vfx: vial(19, 12), blink: 1, ms: 120 }, { recolor: { e: BLUE }, ms: 300 }, { ms: 300 },
    ] },
    // Preening: he smooths the feather ruff in his cowl, then shakes the stardust off his hood.
    preen: { loop: false, frames: [
      { head: [-1, 1], ms: 300 }, { head: [-1, 2], dx: -1, ms: 140 }, { head: [-1, 2], dx: 1, ms: 140 },
      { head: [-1, 1], ms: 200 },
      { dx: -1, lift: TIP(-1, 0), vfx: [["dots", STAR, 3, 5, 8, 4, 13, 5]], ms: 120 },
      { dx: 1, lift: TIP(1, 0), vfx: [["dots", STAR, 2, 9, 9, 8, 14, 10]], ms: 120 },
      { vfx: [["dots", DEEPB, 2, 14, 8, 13, 15, 14]], ms: 200 },
      { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Startled: he jumps, the cowl's tip shoots straight up and the star in the staff flares.
    startle: { loop: false, frames: [
      { dy: -3, lift: TIP(1, -2), fx: [["bang", 14, -6]], recolor: { O: WHITE_ }, lamp: lit(25, 3, 16), glow: 1, ms: 120 },
      { dy: -2, lift: TIP(1, -2), fx: [["bang", 14, -6]], recolor: { O: WHITE_ }, glow: 1, ms: 120 },
      { lift: TIP(1, -1), fx: [["bang", 14, -6]], ms: 160 },
      { fx: [["bang", 14, -6]], ms: 300 }, { blink: 1, ms: 110 }, { ms: 400 },
    ] },
    // Sun: a creature of the night, he raises the staff and the moon slides over the sun; in the eclipse
    // he basks, eyes glowing.
    sun: { loop: true, frames: [
      { head: [0, -1], lean: -1, vfx: SUN_(0), ms: 500 },
      { head: [0, -1], lean: -1, gear: [0, -1], vfx: SUN_(1), ms: 400 },
      { head: [0, -1], lean: -1, gear: [0, -1], recolor: { e: BLUE, S: WHITE_ }, vfx: SUN_(2), glow: 1, ms: 900 },
      { head: [0, -1], lean: -1, blink: 1, recolor: { S: WHITE_ }, vfx: SUN_(2), ms: 700 },
    ] },
    // Threat: the staff levelled at us, the face goes dark in the cowl and only the eyes burn; shards of
    // starlight crackle round the crescent.
    threat: { loop: true, frames: [
      { drop: STAFF, draw: A(25.5, 14, -60), lean: 1, recolor: { f: "#2a2e4a", e: WHITE_, O: WHITE_ }, vfx: [...tw(...orb(25.5, 14, -60), 3, BLUE)], lamp: null, glow: 1, ms: 420 },
      { drop: STAFF, draw: A(25.5, 14, -60), lean: 1, dx: 1, recolor: { f: "#2a2e4a", e: WHITE_ }, fx: [["vein", 19, -5, BLUE]], vfx: [["dots", STAR, 37, -2, 31, -1, 36, 4]], lamp: null, glow: 1, ms: 90 },
      { drop: STAFF, draw: A(25.5, 14, -60), lean: 1, dx: -1, recolor: { f: "#2a2e4a", e: WHITE_ }, fx: [["vein", 19, -5, BLUE]], vfx: [["dots", BLUE, 38, 1, 32, -3, 30, 4]], lamp: null, glow: 1, ms: 90 },
      { drop: STAFF, draw: A(25.5, 14, -60), lean: 1, recolor: { f: "#2a2e4a", e: BLUE, O: WHITE_ }, lamp: null, glow: 1, ms: 300 },
    ] },
    // Gaping: a shooting star crosses the sky and he follows it with his head up, struck.
    gape: { loop: true, frames: [
      { head: [-1, -1], lean: -1, vfx: [["trail", -2, -6, 6, -4, STAR], ["dots", WHITE_, 6, -4]], ms: 160 },
      { head: [0, -1], lean: -1, vfx: [["trail", 4, -5, 16, -2, STAR], ["dots", WHITE_, 16, -2]], ms: 160 },
      { head: [1, -1], lean: -1, vfx: [["trail", 14, -3, 26, 0, STAR], ["dots", WHITE_, 26, 0]], ms: 160 },
      { head: [1, -1], lean: -1, vfx: [["trail", 24, -1, 31, 1, DEEPB]], ms: 200 },
      { head: [1, -1], lean: -1, blink: 1, ms: 120 }, { head: [1, -1], lean: -1, ms: 500 }, { ms: 400 },
    ] },
    // Editing: he redraws a constellation with the staff's tip, line by line, and it glows when done.
    edit: { loop: true, frames: [
      { gear: [1, -1], vfx: sky([[29, 2], [32, 6], [29, 9], [33, 11]], []), ms: 200 },
      { gear: [2, 0], vfx: sky([[29, 2], [32, 6], [29, 9], [33, 11]], [[0, 1]]), ms: 200 },
      { gear: [1, 1], vfx: sky([[29, 2], [32, 6], [29, 9], [33, 11]], [[0, 1], [1, 2]]), ms: 200 },
      { gear: [2, 1], vfx: sky([[29, 2], [32, 6], [29, 9], [33, 11]], [[0, 1], [1, 2], [2, 3]]), ms: 220 },
      { vfx: sky([[29, 2], [32, 6], [29, 9], [33, 11]], [[0, 1], [1, 2], [2, 3]], WHITE_, BLUE), recolor: { O: WHITE_ }, glow: 1, ms: 280 },
      { vfx: [["dots", DEEPB, 29, 2, 32, 6, 29, 9, 33, 11]], ms: 220 },
    ] },
    // Flying (the take-off, before he turns into his bird): the robe's stars light and he floats up on them.
    fly: { loop: true, frames: [
      { recolor: { S: WHITE_ }, vfx: [["ring", 11, 35, 8, 1, BLUE, true]], glow: 1, ms: 200 },
      { dy: -3, recolor: { S: WHITE_ }, vfx: [["ring", 11, 35, 7, 1, DEEPB, true], ["dots", STAR, 4, 33, 18, 32]], glow: 1, ms: 220 },
      { dy: -6, recolor: { S: WHITE_ }, vfx: [["dots", STAR, 3, 31, 19, 30, 11, 34]], glow: 1, ms: 300 },
      { dy: -7, recolor: { S: WHITE_ }, vfx: [["dots", BLUE, 6, 33, 16, 32]], glow: 1, ms: 300 },
      { dy: -4, ms: 200 }, { dy: -1, ms: 160 }, { band: 1, ms: 200 }, { ms: 500 },
    ] },
  };
}
