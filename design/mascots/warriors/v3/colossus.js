// Era II. The Thunderfist Colossus's own clips, every one of them here. Who he is, in every clip: the
// California condor, the biggest bird of the flock, as a brawler: loud, proud, quick to flush red and
// quicker to laugh, and soft on anything small. No weapon: his fists, in stone gauntlets bound with
// copper. His gift is thunder (the condor is the thunder's bird in old stories): the copper crackles
// with his mood and goes dark when he is told to stop, lightning answers his fists, the ground shakes,
// and a little storm cloud of his own follows him about (it dozes over him, rains on him while he
// waits). His crew is the mountain's: Tinder, a condor chick with a spark for a crest, a goat that butts
// boulders, and a stormling, a cloud no bigger than a sheep, watering a sprout.
{
  // transform.js (which has hash01) loads after this file: a copy of it, for the jagged and scattered effects.
  const h01 = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
  const NAME = "Thunderfist Colossus";
  const BOLT = "#fff1a8", ZAP = "#ffd25a", SPARK = "#ffffff", COPPER = "#e0985a", ROCK = "#7a7a84", DUST = "#a39a80";
  // His front fist, all of it (gauntlet, band, knuckle lines): it leaves the drawing when an arm is drawn.
  const RF = { chars: "gcGa", cols: [17, 29], rows: [14, 27] };
  // That same fist as a picture, outlined, top-left at (x, y): cuff, back of the hand, knuckles, fingers.
  const FIST = { K: "#15141a", a: "#34343c", b: "#55555e", d: "#7a7a84", e: "#a4a4ae", o: "#8a4a22", O: "#e0985a" };
  const fist = (x, y, hot) => pix(x, y, [
    ".KKKKKKKKK.", "KoOOOOOOOoK", "KdeeedeeedK", "KbddddddddK", "KbddddddbbK", "KeKeKeKedbK", "KbbKbbKbbaK", "KbbKbbKbbaK", "KaaKaaKaaaK", ".KKKKKKKKK.",
  ], hot ? { ...FIST, o: ZAP, O: BOLT } : FIST);
  // The arm out of the shoulder to that fist, then the fist over its end.
  const ARM = (fx, fy, hot) => ({ drop: RF, draw: [["limb", 25, 11, fx + 5, fy + 4, 5, "vamb", "vamb"]], vfx: fist(fx, fy, hot) });
  const withVfx = (pose, more) => ({ ...pose, vfx: [...pose.vfx, ...more] });
  // A lightning bolt: a jagged solid line, each kink a pixel or two off the straight path.
  const zig = (x0, y0, x1, y1, seed = 0, c = BOLT) => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3)), pts = [];
    const px = -(y1 - y0), py = x1 - x0, len = Math.hypot(px, py) || 1;
    for (let i = 0; i <= n; i++) {
      const k = i === 0 || i === n ? 0 : ((h01(i, seed) * 4) | 0) - 1.5;
      pts.push([Math.round(x0 + ((x1 - x0) * i) / n + (px / len) * k), Math.round(y0 + ((y1 - y0) * i) / n + (py / len) * k)]);
    }
    const out = [];
    for (let i = 0; i < n; i++) out.push(...lineOf(...pts[i], ...pts[i + 1]).flat());
    return ["dots", c, ...out];
  };
  // Crackle on the copper bands: a few bright points that jump about with the seed.
  const crackle = (seed) => ["dots", BOLT, ...[[18, 17], [19, 21], [3, 18], [24, 24], [5, 23]].filter((_, i) => (i + seed) % 2).flat()];
  const HOT = { c: BOLT, z: BOLT, Q: BOLT };
  const groundRing = (cx, r, c) => ["ring", cx, 35, r, 1, c, true];

  ANIM[NAME] = {
    head: { chars: "hHepnrEj", rows: [0, 6] }, eyes: { chars: "eE", to: "H" }, glow: { e: ZAP, c: "#f0b070" }, top: [17, -1],
    gear: { chars: "gcGa", rows: [14, 27], cols: [17, 29] },
    // Pounds the ground with the front fist: the copper sparks where it lands.
    work: [
      { ms: 220 }, { gear: [0, -2], ms: 160 }, { gear: [0, 1], vfx: [groundRing(24, 4, DUST), ["dots", ZAP, 22, 27, 27, 26]], dy: 1, ms: 120 }, { ms: 300 },
    ],
  };

  // Thunderclap: he raises the front fist, the sky strikes it, he brings it down on the ground and the
  // thunder runs along the earth and bursts far off.
  ACTIONS[NAME] = [
    { band: 1, recolor: HOT, vfx: [crackle(0)], ms: 200 },
    { ...withVfx(ARM(20, -4), [zig(24, -8, 24, -4, 1)]), ms: 150 },
    { ...withVfx(ARM(20, -4, 1), [zig(23, -8, 25, -4, 2), ["dots", SPARK, 19, -5, 30, -3, 18, 2, 30, 1]]), recolor: HOT, glow: 1, lean: -1, ms: 160 },
    { ...withVfx(ARM(22, 26, 1), [["trail", 24, -2, 26, 24, BOLT], groundRing(26, 5, BOLT)]), recolor: HOT, lean: 1, dy: 1, ms: 80 },
    { ...withVfx(ARM(22, 27), [zig(30, 34, 44, 33, 3), groundRing(26, 9, ZAP), ["dots", ROCK, 21, 28, 33, 26, 18, 31]]), lean: 1, dy: 1, ms: 90 },
    { ...withVfx(ARM(22, 27), [zig(42, 34, 57, 33, 4), ["dots", ROCK, 37, 29, 46, 27]]), lean: 1, ms: 90 },
    { vfx: [["burst", 58, 30, 6, ZAP], zig(58, 20, 58, 34, 5, SPARK), groundRing(58, 6, BOLT)], ms: 140 },
    { vfx: [["puff", 58, 31, 3], ["dots", ROCK, 52, 26, 63, 27, 55, 22]], ms: 200 },
    { vfx: [["puff", 59, 29, 2]], ms: 200 },
    { ms: 380 },
  ];

  RUN[NAME] = {
    back: { rows: [27, 35], cols: [3, 12], chars: "lLkdK" }, front: { rows: [27, 35], cols: [17, 24], chars: "lLkdK" }, top: 26, dust: [8, 20],
    // He charges with the front fist cocked, knuckles first.
    extra: { gear: [1, -2] },
  };

  // Done: he beats his chest, twice, and roars at the sky; it answers with two bolts that strike his
  // shoulders, and the copper on his fists burns white.
  DONE[NAME] = [
    { gear: [-3, -4], ms: 150 },
    { gear: [-1, -2], vfx: [["dots", ZAP, 14, 13, 16, 11]], dy: 1, ms: 110 },
    { gear: [-3, -4], ms: 150 },
    { gear: [-1, -2], vfx: [["dots", ZAP, 14, 13, 16, 11]], dy: 1, ms: 110 },
    { head: [1, -1], fx: [["vein", 18, -2, ZAP]], ms: 260 },
    { head: [1, -1], vfx: [zig(4, -8, 4, 2, 6), zig(26, -8, 25, 2, 7)], recolor: HOT, glow: 1, ms: 90 },
    { head: [1, -1], vfx: [zig(3, -8, 4, 2, 8, SPARK), zig(25, -8, 26, 2, 9, SPARK), ["burst", 4, 3, 3, ZAP], ["burst", 25, 3, 3, ZAP]], recolor: HOT, glow: 1, ms: 110 },
    { head: [1, -1], vfx: [crackle(1), ["dots", BOLT, 3, 2, 8, 1, 13, 3, 18, 2]], recolor: HOT, glow: 1, ms: 220 },
    { vfx: [crackle(0)], recolor: HOT, glow: 1, ms: 400 },
    { ms: 500 },
  ];

  // Idle: he cracks his knuckles one by one (a spark at each), then rolls his neck.
  IDLE[NAME] = idleOf([
    { gear: [-1, 0], ms: 200 },
    { gear: [-1, 0], vfx: [["dots", ZAP, 23, 19]], ms: 120 }, { ms: 140 },
    { gear: [-1, 0], vfx: [["dots", ZAP, 26, 19]], ms: 120 }, { ms: 180 },
    { recolor: HOT, vfx: [crackle(1)], ms: 120 },
    { head: [-1, 0], ms: 260 }, { head: [-1, 1], ms: 200 }, { head: [1, 1], ms: 200 }, { head: [1, 0], blink: 1, ms: 160 },
  ]);

  // Sleep: the head sinks into the ruff; a small storm cloud dozes over him, rumbling now and then.
  const CLOUD = (x, y, dark) => pix(x, y, [".ccc..", "cCCCcc", "cCCCCc", ".cccc."], { c: dark ? "#3a3a44" : "#55545f", C: dark ? "#55545f" : "#7c7b86" });
  SLEEP[NAME] = [
    { head: [0, 2], band: 1, blink: 1, vfx: CLOUD(17, -7), fx: [["zs", 24, -6, "#b8b8c4"]], ms: 1400 },
    { head: [0, 2], blink: 1, vfx: [...CLOUD(17, -7, 1), zig(15, -4, 15, -1, 3, ZAP)], fx: [["zs", 24, -6, "#b8b8c4"]], ms: 160 },
    { head: [0, 2], blink: 1, vfx: CLOUD(17, -7), fx: [["zs", 24, -6, "#b8b8c4"], ["z", 26, -8, "#b8b8c4"]], ms: 1300 },
    { head: [0, 2], band: 1, blink: 1, vfx: CLOUD(17, -7), fx: [["zs", 24, -6, "#b8b8c4"]], ms: 1400 },
  ];

  // Approval: he knocks his fists together, clang, clang, and waits, sparks dropping.
  const BG = ["bang", 18, -1];
  APPROVAL[NAME] = [
    { dy: -1, fx: [BG], ms: 110 },
    { gear: [-3, -1], fx: [BG], vfx: [["burst", 15, 21, 2, ZAP]], recolor: HOT, ms: 140 },
    { fx: [BG], vfx: [["dots", ZAP, 15, 25]], ms: 260 },
    { gear: [-3, -1], fx: [BG], vfx: [["burst", 15, 21, 2, ZAP]], recolor: HOT, ms: 140 },
    { fx: [BG], vfx: [["dots", ZAP, 15, 29]], glow: 1, ms: 700 },
    { blink: 1, fx: [BG], ms: 120 },
  ];

  // Search: he thumps the ground and listens for the echo: ripples run out across the earth, one way,
  // then the other, his head bent to them.
  SEARCH[NAME] = [
    { gear: [0, 1], dy: 1, vfx: [groundRing(24, 3, DUST)], ms: 120 },
    { head: [1, 1], vfx: [groundRing(30, 4, DUST)], ms: 220 },
    { head: [1, 1], vfx: [groundRing(32, 7, ROCK)], ms: 220 },
    { head: [1, 1], blink: 1, ms: 120 },
    { gear: [0, 1], dy: 1, vfx: [groundRing(4, 3, DUST)], ms: 120 },
    { head: [-1, 1], vfx: [groundRing(2, 4, DUST)], ms: 220 },
    { head: [-1, 1], vfx: [groundRing(0, 7, ROCK)], ms: 220 },
    { ms: 300 },
  ];

  // Fail: a huge punch at nothing, he overbalances and stumbles; his own lightning finds his head, the
  // ruff smokes, and he sits down hard.
  const SAT = { sink: { by: 5 }, recolor: { R: "#55545f" } };
  FAIL[NAME] = [
    { ...ARM(21, 9), ms: 140 },
    { ...withVfx(ARM(29, 10), [["trail", 22, 12, 30, 12, "#bcc6d2"]]), lean: 1, dx: 1, ms: 90 },
    { ...withVfx(ARM(30, 12), []), lean: 1, dx: 2, ms: 160 },
    { lean: 1, dx: 1, head: [1, 1], ms: 120 },
    { vfx: [zig(15, -8, 15, 0, 4)], recolor: HOT, glow: 1, fx: [["bang", 22, -1]], ms: 90 },
    { vfx: [zig(14, -8, 16, 0, 5, SPARK), ["burst", 15, 0, 3, ZAP]], recolor: { ...HOT, R: "#55545f" }, blink: 1, ms: 120 },
    { ...SAT, sink: { by: 2 }, vfx: [["puff", 17, 2, 2]], blink: 1, ms: 100 },
    { ...SAT, vfx: [["puff", 18, 0, 2], ["puff", 6, 34, 1], ["puff", 18, 34, 1]], ms: 200 },
    ...SHAKE({ ...SAT, vfx: [["puff", 19, -2, 1]], fx: [["dizzy", 15, 0, ZAP]] }, 4, 80),
    ...DOWN(17, 3, { ...SAT, vfx: [["puff", 19, -1, 1]] }),
  ];

  // Hello: a fist bump to us, knuckles first, a spark where it would meet ours; then a nod.
  HELLO[NAME] = [
    { gear: [1, -1], ms: 160 },
    { gear: [2, -2], vfx: [["burst", 30, 18, 2, ZAP]], ms: 220 },
    { gear: [2, -2], recolor: HOT, vfx: [["dots", BOLT, 31, 15, 32, 20]], ms: 260 },
    { gear: [1, -1], ms: 120 },
    { head: [0, 1], ms: 300 }, { head: [0, 1], blink: 1, ms: 120 }, { ms: 500 },
  ];

  // The rest of the island's clips, each his own.
  const MEAT = (x, y) => pix(x, y, [".rr.", "rRRr", "rRRb", ".bb."], { r: "#9a2a28", R: "#c8463a", b: "#f2ecdc" });
  const SCROLL = (x, y) => pix(x, y, ["pPPp", "p..p", "pPPp"], { p: "#c4b08a", P: "#f4ecd6" });
  const BLOCK = (x, y, dent) => pix(x, y, dent
    ? ["dddd", "d.dd", "dDdd", "ddDd", "dddd"]
    : ["dddd", "dDdd", "dddd", "ddDd", "dddd"], { d: ROCK, D: "#55555e" });
  const SUNB = pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" });
  UNIQUE[NAME] = {
    // Thinking: his brow knots; small grey clouds gather over his head, and one rumbles.
    think: { loop: true, frames: [
      { head: [0, 1], ms: 400 },
      { head: [0, 1], vfx: pix(22, -3, ["cc"], { c: "#7c7b86" }), ms: 380 },
      { head: [0, 1], vfx: pix(22, -3, [".cc", "ccc"], { c: "#7c7b86" }), ms: 380 },
      { head: [0, 1], vfx: [...pix(22, -4, [".cc.", "cccc"], { c: "#7c7b86" }), ["dots", ZAP, 24, -2]], ms: 380 },
      { head: [0, 1], vfx: [...pix(22, -4, [".cc.", "cccc"], { c: "#7c7b86" }), zig(23, -2, 22, 2, 2, ZAP)], ms: 120 },
      { head: [0, 1], blink: 1, ms: 160 },
    ] },
    // Reading: a scroll pinched in the giant fist before his face; he squints at it and it nearly tears.
    read: { loop: true, frames: [
      { gear: [0, -6], head: [1, 1], vfx: SCROLL(24, 5), ms: 700 },
      { gear: [0, -6], head: [1, 1], vfx: SCROLL(24, 5), blink: 1, ms: 120 },
      { gear: [0, -6], head: [1, 2], vfx: SCROLL(24, 5), ms: 700 },
      { gear: [1, -6], head: [1, 1], vfx: [...SCROLL(25, 5), ["dots", "#c4b08a", 30, 7]], ms: 300 },
    ] },
    // Asking: a big shrug, both shoulders up, the head tilted under a "?".
    question: { loop: true, frames: [
      { head: [1, 0], band: -1, gear: [0, -1], fx: [["ask", 17, -2, COPPER]], ms: 500 },
      { head: [1, 0], band: -1, gear: [0, -1], fx: [["ask", 17, -2, BOLT]], blink: 1, ms: 120 },
      { head: [1, 0], fx: [["ask", 17, -2, COPPER]], ms: 600 },
    ] },
    // Listening: he feels it through his feet: ripples come in across the ground to him.
    listen: { loop: true, frames: [
      { head: [1, 1], vfx: [groundRing(34, 7, ROCK)], ms: 240 },
      { head: [1, 1], vfx: [groundRing(32, 5, DUST)], ms: 240 },
      { head: [1, 1], vfx: [groundRing(29, 3, DUST)], recolor: HOT, ms: 240 },
      { head: [1, 1], blink: 1, ms: 120 }, { head: [1, 1], ms: 400 },
    ] },
    // Speaking: a rumbling voice; the words come with a growl of thunder lines off the beak.
    speak: { loop: true, frames: [
      { fx: [["talk", 20, -5, COPPER]], vfx: [["dots", ROCK, 16, 7, 17, 6]], ms: 180 },
      { band: 1, fx: [["talk", 20, -5, COPPER]], vfx: [["dots", ROCK, 16, 7, 18, 6, 19, 7]], ms: 160 },
      { fx: [["talk", 20, -5, BOLT]], vfx: [zig(16, 7, 20, 6, 1, ZAP)], ms: 160 },
      { blink: 1, ms: 110 }, { ms: 260 },
    ] },
    // Dancing: heavy stomps, left and right; the ground jumps and the notes are copper.
    dance: { loop: true, frames: [
      { dx: -1, gear: [0, -1], vfx: [["puff", 7, 34, 1]], fx: [["note", 10, -3, COPPER]], ms: 220 },
      { dy: 1, band: 1, vfx: [groundRing(8, 4, DUST)], ms: 160 },
      { dx: 1, gear: [0, 1], vfx: [["puff", 16, 34, 1]], fx: [["note", 24, -3, COPPER]], ms: 220 },
      { dy: 1, band: 1, vfx: [groundRing(16, 4, DUST)], ms: 160 },
    ] },
    // Swallowing: a lump of carrion in the fist, raised, gulped whole, head back.
    swallow: { loop: false, frames: [
      { gear: [0, -2], vfx: MEAT(22, 13), ms: 260 },
      { gear: [0, -7], head: [0, -1], vfx: MEAT(13, 4), ms: 220 },
      { head: [0, -1], band: 1, vfx: MEAT(13, 5).map((d) => d.slice(0, 4)), ms: 220 },
      { head: [0, -1], band: 1, ms: 200 },
      { blink: 1, ms: 120 }, { vfx: [["dots", "#9a2a28", 14, 7, 15, 7]], ms: 400 },
    ] },
    // Preening: he ruffles the black ruff with his beak; a long feather comes loose and drifts down.
    preen: { loop: false, frames: [
      { head: [-1, 1], ms: 280 }, { head: [-2, 1], dx: -1, ms: 140 }, { head: [-1, 1], dx: 1, ms: 140 },
      { vfx: [["dots", "#2b2a33", 8, 4, 9, 4, 10, 3]], ms: 220 },
      { vfx: [["dots", "#2b2a33", 8, 12, 9, 13, 10, 13]], ms: 220 },
      { vfx: [["dots", "#2b2a33", 7, 25, 8, 25, 9, 26]], ms: 260 },
      { vfx: [["dots", "#2b2a33", 6, 34, 7, 34, 8, 34]], blink: 1, ms: 300 }, { ms: 400 },
    ] },
    // Startled: he jumps and puts his fists up, the copper crackling.
    startle: { loop: false, frames: [
      { dy: -3, gear: [0, -4], fx: [["bang", 18, -3]], recolor: HOT, vfx: [crackle(0)], ms: 120 },
      { dy: -2, gear: [0, -4], fx: [["bang", 18, -3]], recolor: HOT, vfx: [crackle(1)], ms: 120 },
      { gear: [0, -3], fx: [["bang", 18, -3]], ms: 300 },
      { blink: 1, ms: 110 }, { ms: 400 },
    ] },
    // Sun: as the condor does, he opens up to the sun: chest out, head back, the white shoulders lit.
    sun: { loop: true, frames: [
      { lean: -1, head: [0, -1], gear: [2, -1], blink: 1, recolor: { w: "#ffffff" }, vfx: [...SUNB, ["dots", "#f2d98a", 4, -1, 5, 1]], ms: 900 },
      { lean: -1, head: [0, -1], gear: [2, -1], blink: 1, band: 1, recolor: { w: "#ffffff" }, vfx: [...SUNB, ["dots", "#f2d98a", 5, 0, 6, 2]], ms: 900 },
    ] },
    // Threat: his bare head flushes red, as the real bird's does; fists up in guard, lightning between them.
    threat: { loop: true, frames: [
      { gear: [-1, -4], recolor: { ...HOT, H: "#d8302a", h: "#e8584a", n: "#9a1a18" }, vfx: [zig(5, 16, 18, 12, 1)], glow: 1, ms: 420 },
      { gear: [-1, -4], dx: 1, recolor: { ...HOT, H: "#d8302a", h: "#e8584a", n: "#9a1a18" }, fx: [["vein", 18, -2]], vfx: [zig(5, 17, 18, 11, 2, SPARK)], glow: 1, ms: 90 },
      { gear: [-1, -4], dx: -1, recolor: { ...HOT, H: "#d8302a", h: "#e8584a", n: "#9a1a18" }, fx: [["vein", 18, -2]], vfx: [zig(5, 15, 18, 13, 3)], glow: 1, ms: 90 },
      { gear: [-1, -4], recolor: { H: "#d8302a", h: "#e8584a", n: "#9a1a18" }, ms: 300 },
    ] },
    // Gaping: a vast yawn, head back, beak wide; a little thunder rolls out of it.
    gape: { loop: true, frames: [
      { head: [0, -1], lean: -1, ms: 260 },
      { head: [0, -1], lean: -1, blink: 1, vfx: [["dots", "#2a0a0a", 14, 6, 15, 6, 14, 7, 15, 7]], ms: 500 },
      { head: [0, -1], lean: -1, blink: 1, vfx: [["dots", "#2a0a0a", 14, 6, 15, 6, 14, 7, 15, 7], ["dots", "#7c7b86", 13, -3, 14, -4, 15, -3]], ms: 400 },
      { band: 1, ms: 200 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Editing: he shapes a block of stone with his knuckles, chips flying, a dent at each blow.
    edit: { loop: true, frames: [
      { vfx: BLOCK(26, 29), ms: 200 },
      { gear: [1, 2], vfx: [...BLOCK(26, 29), ["dots", ROCK, 31, 27, 30, 25]], dy: 1, ms: 110 },
      { vfx: BLOCK(26, 29, 1), ms: 200 },
      { gear: [1, 2], vfx: [...BLOCK(26, 29, 1), ["dots", ROCK, 31, 26, 32, 28], ["dots", ZAP, 28, 28]], dy: 1, ms: 110 },
      { vfx: BLOCK(26, 29, 1), blink: 1, ms: 120 }, { vfx: BLOCK(26, 29, 1), ms: 300 },
    ] },
    // Flying (the take-off, before he turns into his bird): a crouch, a huge leap, the ground cracking.
    fly: { loop: true, frames: [
      { band: 1, dy: 1, ms: 220 },
      { dy: -3, vfx: [groundRing(12, 6, DUST), ["dots", ROCK, 4, 33, 21, 32]], ms: 120 },
      { dy: -6, vfx: [["dots", ROCK, 2, 30, 23, 29]], ms: 160 },
      { dy: -7, ms: 220 }, { dy: -4, ms: 120 }, { dy: -1, ms: 90 },
      { band: 1, dy: 1, vfx: [groundRing(12, 9, ROCK), ["puff", 5, 34, 1], ["puff", 19, 34, 1]], ms: 200 }, { ms: 500 },
    ] },
  };
  bigger(NAME);

  // Every clip from here on is written straight in his 40 x 48 grid (after bigger(), so none of it is
  // scaled). Each moves the body as well as the head: an arm, a shoulder, a leg, the weight from foot
  // to foot; and each has its own reason, its own beat, never the shape of another clip.
  {
    const LA = (dx, dy) => [{ rows: [13, 19], cols: [0, 6], chars: "TtBw", dx, dy }, { rows: [20, 30], cols: [0, 8], chars: "cgGa", dx, dy }];
    const RA = (dx, dy) => [{ rows: [13, 19], cols: [33, 39], chars: "Bw", dx, dy }, { rows: [20, 30], cols: [31, 39], chars: "cgGa", dx, dy }];
    // A shoulder is the pauldron and the arm under it; the pauldron moves first so the arm never takes it along.
    const LS = (dx, dy) => [{ rows: [3, 12], cols: [0, 11], chars: "gGacQ", dx, dy }, ...LA(dx, dy)];
    const RS = (dx, dy) => [{ rows: [3, 12], cols: [28, 39], chars: "gGacQ", dx, dy }, ...RA(dx, dy)];
    const LL = (dx, dy) => ({ rows: [36, 47], cols: [8, 16], chars: "dlLkKfuq", dx, dy });
    const RL = (dx, dy) => ({ rows: [36, 47], cols: [23, 31], chars: "dlLkKfuq", dx, dy });
    const ring = (cx, r, c) => ["ring", cx, 47, r, 1, c, true];
    const crk = (seed) => ["dots", BOLT, ...[[3, 12], [8, 12], [31, 12], [36, 12], [2, 20], [5, 20], [34, 20], [37, 20]].filter((_, i) => (i + seed) % 2).flat()];
    // A fist out of the drawing on a drawn arm: the right from his right shoulder, the left from his left.
    const RF2 = (fx, fy, hot, sy = 15) => ({ drop: [{ chars: "gcGa", rows: [18, 34], cols: [31, 39] }], draw: [["limb", 35, sy, fx + 5, fy + 4, 5, "vamb", "vamb"]], vfx: fist(fx, fy, hot) });
    const LF2 = (fx, fy, hot, sy = 15) => ({ drop: [{ chars: "gcGa", rows: [18, 34], cols: [0, 8] }], draw: [["limb", 3, sy, fx + 5, fy + 4, 5, "vamb", "vamb"]], vfx: fist(fx, fy, hot) });
    // Parts of a pose put together: their lists add up, the rest is the last one's.
    const P = (...ps) => ps.reduce((a, p) => {
      const o = { ...a, ...p };
      for (const k of ["moves", "legs", "drop", "draw", "vfx", "fx"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
      return o;
    }, {});
    const RED = { H: "#d8302a", h: "#e8584a", n: "#9a1a18" };
    const MOUTH = ["dots", "#2a0a0a", 19, 8, 20, 8, 19, 9, 20, 9];
    const cloud = (x, y, dark) => pix(x, y, ["..cc...", ".cCCcc.", "cCCCCCc", ".ccccc."], { c: dark ? "#3a3a44" : "#55545f", C: dark ? "#55545f" : "#7c7b86" });
    const meat = (x, y) => pix(x, y, [".rrr.", "rRRRr", "rRRRb", ".rbb."], { r: "#9a2a28", R: "#c8463a", b: "#f2ecdc" });
    const page = (x, y, line, n = 5) => pix(x, y, ["rRRRRRRRRRRRRr", ...Array.from({ length: n }, (_, i) => (i === line ? "pPeeeePeeeePPp" : i % 2 ? "pPddPdddPddPPp" : "pPdddPddPdddPp")), "rRRRRRRRRRRRRr"],
      { r: "#8a6a3a", R: "#c4a46a", p: "#c4b08a", P: "#f4ecd6", d: "#a8987a", e: "#5a3a1a" });
    const stone = (x, y, s) => pix(x, y, [
      ["dddddd", "dDdddd", "dddddd", "ddddDd", "dddddd", "dddddd"],
      ["dddd.d", "dDd..d", "dddddd", "ddddDd", "dddddd", "dddddd"],
      ["..dd..", ".dDdd.", "dddddd", ".dddD.", "dddddd", "dddddd"],
    ][s], { d: ROCK, D: "#55555e" });
    const sunb = pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" });
    // In profile (side: 1), facing right: the near pauldron and gauntlet toward us, the far fist's
    // knuckles past the chest. The near upper arm lies over the body, so only the gauntlet moves.
    const S = { side: 1 };
    const SNL = (dx, dy) => ({ rows: [36, 47], cols: [17, 28], chars: "dlLkKfuq", dx, dy });
    const SFL = (dx, dy) => ({ rows: [36, 47], cols: [8, 16], chars: "dlLkKfuq", dx, dy });
    const SNF = (dx, dy) => [{ rows: [20, 30], cols: [10, 22], chars: "cgGao", dx, dy, to: "B" }];
    const SFF = (dx, dy) => [{ rows: [20, 29], cols: [26, 32], chars: "cgGa", dx, dy }];
    // The shoulders: the pauldrons first, so a fist never takes one along.
    const SSH = (dx, dy) => [{ rows: [3, 12], cols: [7, 26], chars: "gGacQ", dx, dy }, ...SNF(dx, dy), ...SFF(dx, dy)];
    // The near fist out of the drawing on a drawn arm from the near shoulder.
    const SNF2 = (fx, fy, hot) => ({ side: 1, drop: [{ chars: "cgGao", rows: [20, 30], cols: [10, 22], to: "B" }], draw: [["limb", 16, 14, fx + 5, fy + 4, 5, "vamb", "vamb"]], vfx: fist(fx, fy, hot) });
    const scrk = (seed) => ["dots", BOLT, ...[[9, 12], [14, 12], [19, 12], [12, 20], [17, 20], [21, 20], [28, 20]].filter((_, i) => (i + seed) % 2).flat()];

    // Thunderclap, in profile: the near fist up over his head, the sky strikes it, he brings it down on
    // the ground before him and the thunder runs along the earth and bursts far off.
    ACTIONS[NAME] = [
      { ...S, band: 1, recolor: HOT, vfx: [scrk(0)], ms: 200 },
      { ...withVfx(SNF2(10, -7), [zig(15, -12, 15, -7, 1)]), ms: 150 },
      { ...withVfx(SNF2(10, -7, 1), [zig(14, -12, 16, -7, 2), ["dots", SPARK, 9, -8, 22, -6, 8, 1, 22, 0]]), recolor: HOT, glow: 1, lean: -1, ms: 160 },
      { ...withVfx(SNF2(27, 36, 1), [["trail", 16, -3, 30, 34, BOLT], ring(32, 5, BOLT)]), recolor: HOT, lean: 1, dy: 1, legs: [SNL(2, 0)], ms: 80 },
      { ...withVfx(SNF2(27, 37), [zig(38, 45, 55, 44, 3), ring(32, 10, ZAP), ["dots", ROCK, 26, 38, 41, 35, 23, 41]]), lean: 1, dy: 1, legs: [SNL(2, 0)], ms: 90 },
      { ...withVfx(SNF2(27, 37), [zig(54, 45, 72, 44, 4), ["dots", ROCK, 48, 39, 60, 37]]), lean: 1, legs: [SNL(2, 0)], ms: 90 },
      { ...S, legs: [SNL(1, 0)], vfx: [["burst", 74, 40, 7, ZAP], zig(74, 27, 74, 45, 5, SPARK), ring(74, 7, BOLT)], ms: 140 },
      { ...S, vfx: [["puff", 74, 41, 3], ["dots", ROCK, 68, 35, 82, 36, 72, 30]], ms: 200 },
      { ...S, vfx: [["puff", 75, 39, 2]], ms: 200 },
      { ms: 380 },
    ];


    // Idle: he breathes deep, cracks the knuckles of one fist in the other, rolls each shoulder, his
    // weight going from foot to foot.
    IDLE[NAME] = idleOf([
      { moves: RA(-2, 0), ms: 200 },
      { moves: RA(-3, 0), vfx: [["dots", ZAP, 30, 25, 30, 27]], ms: 110 }, { moves: RA(-2, 0), ms: 140 },
      { moves: LA(3, 0), vfx: [["dots", ZAP, 9, 25, 9, 27]], ms: 110 }, { moves: LA(2, 0), ms: 160 },
      { moves: LS(0, -1), lean: -1, legs: [RL(0, -1)], ms: 240 }, { moves: LS(0, 0), lean: -1, ms: 160 },
      { moves: RS(0, -1), lean: 1, legs: [LL(0, -1)], ms: 240 }, { moves: RS(0, 0), lean: 1, ms: 160 },
      { head: [-1, 0], ms: 200 }, { head: [1, 1], ms: 200 }, { head: [1, 0], blink: 1, ms: 140 },
      { recolor: HOT, vfx: [crk(1)], ms: 110 },
    ]);

    // Sleep: on his feet, arms hanging, the head down in the ruff; he sways, a storm cloud dozes over
    // him and grumbles a spark now and then.
    SLEEP[NAME] = [
      { head: [0, 3], band: 1, moves: [...LA(0, 1), ...RA(0, 1)], blink: 1, vfx: cloud(22, -7), fx: [["zs", 30, -5, "#b8b8c4"]], ms: 1300 },
      { head: [0, 3], band: 1, lean: 1, moves: [...LA(0, 1), ...RA(0, 1)], blink: 1, vfx: [...cloud(23, -7, 1), zig(26, -3, 25, 0, 3, ZAP)], fx: [["zs", 31, -5, "#b8b8c4"]], ms: 160 },
      { head: [0, 3], band: 2, lean: 1, moves: [...LA(0, 2), ...RA(0, 2)], blink: 1, vfx: cloud(23, -7), fx: [["zs", 31, -5, "#b8b8c4"], ["z", 34, -8, "#b8b8c4"]], ms: 1300 },
      { head: [0, 3], band: 1, moves: [...LA(0, 1), ...RA(0, 1)], blink: 1, vfx: cloud(22, -7), fx: [["zs", 30, -5, "#b8b8c4"]], ms: 1200 },
    ];

    // Approval: he lifts his left palm and smacks his right fist into it, clang, clang, then waits,
    // tapping a foot.
    const BG = ["bang", 20, -7];
    APPROVAL[NAME] = [
      { dy: -1, moves: [...LA(3, -5), ...RA(0, -3)], fx: [BG], ms: 160 },
      { ...P({ moves: LA(3, -5) }, RF2(10, 15, 1)), band: 1, fx: [BG], vfx: [...fist(10, 15, 1), ["burst", 12, 19, 3, ZAP]], recolor: HOT, ms: 110 },
      { moves: [...LA(3, -5), ...RA(0, -3)], fx: [BG], vfx: [["dots", ZAP, 12, 26, 13, 30]], ms: 220 },
      { ...P({ moves: LA(3, -5) }, RF2(10, 15, 1)), band: 1, fx: [BG], vfx: [...fist(10, 15, 1), ["burst", 12, 19, 3, ZAP]], recolor: HOT, ms: 110 },
      { moves: LA(1, -2), fx: [BG], glow: 1, vfx: [["dots", ZAP, 12, 34]], ms: 300 },
      { legs: [RL(0, -2)], fx: [BG], glow: 1, ms: 200 }, { fx: [BG], glow: 1, vfx: [ring(27, 3, DUST)], ms: 200 },
      { legs: [RL(0, -2)], fx: [BG], blink: 1, ms: 200 }, { fx: [BG], vfx: [ring(27, 3, DUST)], ms: 260 },
    ];

    // Search, in profile: he crouches and drives his fist into the ground before him, then listens for
    // the echo with his head down: the ripples run out ahead, come back from behind.
    SEARCH[NAME] = [
      { ...S, band: 2, moves: SNF(1, -3), lean: 1, ms: 220 },
      { ...SNF2(26, 37), band: 2, dy: 1, vfx: [...fist(26, 37), ring(32, 4, DUST), ["puff", 37, 45, 2]], ms: 110 },
      { ...SNF2(26, 37), band: 2, head: [1, 2], vfx: [...fist(26, 37), ring(36, 8, ROCK)], ms: 240 },
      { ...SNF2(26, 37), band: 2, head: [1, 2], blink: 1, vfx: [...fist(26, 37), ring(40, 12, DUST)], ms: 200 },
      { ...S, band: 1, head: [-1, 2], legs: [SFL(-1, 0)], vfx: [ring(2, 9, DUST)], ms: 240 },
      { ...S, band: 1, head: [-1, 2], legs: [SFL(-1, 0)], vfx: [ring(5, 5, ROCK)], recolor: HOT, ms: 240 },
      { ...S, head: [-1, 1], vfx: [ring(8, 2, DUST)], ms: 220 }, { ...S, ms: 300 },
    ];

    // Done: two blows on his chest, one fist then the other; both fists go up, he roars, and the sky
    // strikes them both.
    DONE[NAME] = [
      { ...RF2(14, 13), moves: LA(0, -1), ms: 150 },
      { ...RF2(15, 15), band: 1, vfx: [...fist(15, 15), ["burst", 19, 19, 3, ZAP]], ms: 110 },
      { ...LF2(14, 13), moves: RA(0, -1), ms: 150 },
      { ...LF2(13, 15), band: 1, vfx: [...fist(13, 15), ["burst", 18, 19, 3, ZAP]], ms: 110 },
      { ...P(RF2(28, -2), LF2(1, -2)), head: [0, -1], vfx: [...fist(28, -2), ...fist(1, -2), MOUTH], ms: 240 },
      { ...P(RF2(28, -2, 1), LF2(1, -2, 1)), head: [0, -1], vfx: [...fist(28, -2, 1), ...fist(1, -2, 1), MOUTH, zig(34, -8, 33, -3, 6), zig(6, -8, 6, -3, 7)], recolor: HOT, glow: 1, ms: 100 },
      { ...P(RF2(28, -2, 1), LF2(1, -2, 1)), head: [0, -1], vfx: [...fist(28, -2, 1), ...fist(1, -2, 1), MOUTH, ["burst", 33, -2, 4, ZAP], ["burst", 6, -2, 4, ZAP]], recolor: HOT, glow: 1, ms: 120 },
      { moves: [...LS(0, -1), ...RS(0, -1)], band: -1, vfx: [crk(0), crk(1)], recolor: HOT, glow: 1, ms: 300 },
      { vfx: [crk(1)], recolor: HOT, ms: 300 }, { ms: 500 },
    ];

    // Hello: a fist raised high in salute, a spark off the knuckles; then the fist to his heart and a bow.
    HELLO[NAME] = [
      { ...RF2(28, -4), ms: 200 },
      { ...RF2(28, -5, 1), vfx: [...fist(28, -5, 1), ["burst", 33, -6, 3, ZAP]], recolor: HOT, ms: 260 },
      { ...RF2(15, 13), ms: 160 },
      { ...RF2(15, 14), head: [0, 2], band: 1, lean: 0, legs: [RL(1, 0)], ms: 420 },
      { ...RF2(15, 13), head: [0, 1], blink: 1, ms: 140 }, { ms: 400 },
    ];

    // The fail stays his: a punch at nothing, then he stumbles, the right foot catching him.
    FAIL[NAME] = FAIL[NAME].map((f, i) => (i === 1 || i === 2 ? { ...f, legs: [RL(i + 1, 0)] } : i === 3 ? { ...f, legs: [RL(2, -1)] } : f));

    Object.assign(UNIQUE[NAME], {
      // Thinking: his fist under his beak, tapping; grey clouds gather over him and one rumbles.
      think: { loop: true, frames: [
        { ...RF2(15, 11), band: 0, ms: 420 },
        { ...RF2(15, 10), vfx: [...fist(15, 10), ...cloud(26, -6)], ms: 360 },
        { ...RF2(15, 11), band: 1, vfx: [...fist(15, 11), ...cloud(26, -6), ["dots", "#7c7b86", 24, -3]], ms: 360 },
        { ...RF2(15, 10), head: [1, 0], vfx: [...fist(15, 10), ...cloud(26, -7, 1), zig(29, -3, 28, 1, 2, ZAP)], recolor: HOT, ms: 120 },
        { ...RF2(15, 11), head: [1, 0], blink: 1, vfx: [...fist(15, 11), ...cloud(26, -6)], ms: 300 },
        { moves: LA(1, 0), head: [1, 1], legs: [LL(0, -1)], ms: 360 },
      ] },
      // Reading: a scroll held out in both fists; his eyes go down it line by line, then he nods.
      read: { loop: true, frames: [0, 1, 2, 3, 4].map((l) => ({ moves: [...LA(4, -4), ...RA(-4, -4)], head: [l % 2 ? 1 : -1, 1], vfx: page(13, 16, l), ms: l === 4 ? 500 : 420 }))
        .concat([{ moves: [...LA(4, -4), ...RA(-4, -4)], head: [0, 2], band: 1, blink: 1, vfx: page(13, 16, -1), ms: 220 }]) },
      // Asking: a huge shrug, the head sunk between the shoulders, tipped one way then the other; he
      // scratches his bare head with a gauntlet, and his storm cloud puts out a little "?" of lightning.
      question: { loop: true, frames: [
        { moves: [...LS(0, -2), ...RS(0, -2)], head: [1, 1], fx: [["ask", 19, -7, COPPER]], ms: 420 },
        { moves: [...LS(0, -2), ...RS(0, -2)], head: [1, 1], blink: 1, fx: [["ask", 19, -7, BOLT]], ms: 120 },
        { head: [1, 0], fx: [["ask", 19, -7, COPPER]], vfx: [...cloud(26, -7)], ms: 260 },
        { ...RF2(22, -3), head: [-1, 0], vfx: [...fist(22, -3), ...cloud(26, -7)], ms: 200 },
        { ...RF2(23, -4), head: [-1, 1], vfx: [...fist(23, -4), ...cloud(26, -7), ["dots", "#55545f", 21, 0]], ms: 200 },
        { ...RF2(22, -3), head: [-1, 0], vfx: [...fist(22, -3), ...cloud(26, -7, 1), zig(29, -3, 28, 1, 4, ZAP)], recolor: HOT, ms: 160 },
        { moves: [...LA(1, 0), ...RA(-1, 0)], lean: -1, head: [-1, 0], fx: [["ask", 19, -7, COPPER]], ms: 420 },
      ] },
      // Listening: he leans in, his fist raised by his head, and the sound comes in to him in copper rings.
      listen: { loop: true, frames: [
        { ...RF2(28, -1), head: [1, 0], legs: [LL(0, -1)], vfx: [...fist(28, -1), ["arc", 24, 4, 17, -35, 35, COPPER, 1]], ms: 300 },
        { ...RF2(28, -1), head: [1, 0], legs: [LL(0, -1)], vfx: [...fist(28, -1), ["arc", 24, 4, 13, -35, 35, COPPER, 1]], ms: 260 },
        { ...RF2(28, -1), head: [1, 0], band: -1, vfx: [...fist(28, -1), ["arc", 24, 4, 9, -35, 35, ZAP, 1]], ms: 260 },
        { ...RF2(28, 0), head: [1, 1], blink: 1, ms: 140 }, { ...RF2(28, 0), head: [1, 1], ms: 320 },
      ] },
      // Speaking: a deep voice, his fist pumping the words, thunder rolling off the beak.
      speak: { loop: true, frames: [
        { moves: RA(0, -4), fx: [["talk", 26, -6, COPPER]], vfx: [["dots", ROCK, 23, 9, 24, 8]], ms: 180 },
        { moves: RA(0, -1), band: 1, head: [0, 1], fx: [["talk", 26, -6, BOLT]], vfx: [zig(22, 9, 27, 7, 1, ZAP)], ms: 140 },
        { moves: LA(0, -3), head: [-1, 0], fx: [["talk", 26, -6, COPPER]], vfx: [["dots", ROCK, 23, 9, 25, 8, 26, 9]], ms: 200 },
        { moves: LA(0, -1), blink: 1, ms: 110 }, { ms: 260 },
      ] },
      // Dancing: stomp, stomp, the arms swinging, then a hop that cracks the ground.
      dance: { loop: true, frames: [
        { legs: [LL(0, -3)], moves: RA(0, -4), lean: -1, fx: [["note", 6, -6, COPPER]], ms: 200 },
        { band: 1, dy: 1, vfx: [ring(12, 5, DUST), ["puff", 9, 46, 1]], ms: 140 },
        { legs: [RL(0, -3)], moves: LA(0, -4), lean: 1, fx: [["note", 31, -6, COPPER]], ms: 200 },
        { band: 1, dy: 1, vfx: [ring(27, 5, DUST), ["puff", 30, 46, 1]], ms: 140 },
        { dy: -3, moves: [...LS(0, -2), ...RS(0, -2)], legs: [LL(0, -1), RL(0, -1)], fx: [["note", 18, -8, BOLT]], ms: 180 },
        { band: 2, dy: 1, vfx: [ring(19, 10, ROCK), crk(0)], recolor: HOT, ms: 160 },
      ] },
      // Swallowing: a lump of carrion in his fist, up to the beak, head thrown back; the lump goes down
      // his throat and his chest swells.
      swallow: { loop: false, frames: [
        { ...RF2(26, 22), vfx: [...fist(26, 22), ...meat(29, 19)], ms: 260 },
        { ...RF2(16, 12), head: [0, -1], vfx: [...fist(16, 12), ...meat(18, 7)], ms: 220 },
        { head: [0, -2], band: -1, vfx: [MOUTH, ["dots", "#55545f", 19, 11, 20, 11]], ms: 240 },
        { head: [0, -1], vfx: [["dots", "#55545f", 19, 13, 20, 13]], ms: 200 },
        { moves: [...LS(0, -1), ...RS(0, -1)], band: -1, blink: 1, ms: 320 },
        { vfx: [["dots", "#9a2a28", 19, 10, 20, 10]], ms: 400 },
      ] },
      // Preening: his beak deep in the ruff by the left shoulder, a rough shake, a long feather loose.
      preen: { loop: false, frames: [
        { head: [-2, 1], lean: -1, moves: LS(0, -1), ms: 260 },
        { head: [-3, 2], lean: -1, dx: -1, moves: LS(0, -2), ms: 130 },
        { head: [-2, 2], lean: -1, dx: 1, moves: LS(0, -1), ms: 130 },
        { head: [-3, 2], lean: -1, dx: -1, moves: LS(0, -2), ms: 130 },
        { head: [-1, 1], moves: LS(0, -1), vfx: [["dots", "#2b2a33", 10, 12, 11, 12, 12, 11]], ms: 220 },
        { vfx: [["dots", "#2b2a33", 9, 22, 10, 23, 11, 23]], ms: 240 },
        { vfx: [["dots", "#2b2a33", 7, 34, 8, 34, 9, 35]], ms: 260 },
        { blink: 1, vfx: [["dots", "#2b2a33", 6, 46, 7, 46, 8, 46]], ms: 300 }, { ms: 400 },
      ] },
      // Startled: he leaps with his arms flung up and lands in a fighting crouch, fists high, looking round.
      startle: { loop: false, frames: [
        { dy: -4, moves: [...LS(0, -3), ...RS(0, -3)], legs: [LL(-1, 0), RL(1, 0)], fx: [["bang", 20, -8]], recolor: HOT, vfx: [crk(0)], glow: 1, ms: 120 },
        { dy: -2, moves: [...LS(0, -2), ...RS(0, -2)], fx: [["bang", 20, -8]], recolor: HOT, vfx: [crk(1)], ms: 100 },
        // He lands a step back, shoulders still up, and looks round for what it was.
        { band: 1, lean: -1, dx: -1, moves: [...LS(0, -2), ...RS(0, -2)], legs: [LL(-1, 0)], head: [-1, -1], fx: [["bang", 20, -8]], vfx: [["puff", 9, 46, 2]], ms: 240 },
        { band: 1, lean: -1, dx: -1, moves: [...LS(0, -1), ...RS(0, -1)], legs: [LL(-1, 0)], head: [1, -1], ms: 260 },
        { dx: -1, legs: [LL(-1, 0)], head: [1, 0], blink: 1, ms: 160 }, { band: 1, ms: 300 }, { ms: 400 },
      ] },
      // Sun: as the condor does, he opens up: shoulders lifted wide, chest out, head back, eyes shut, the
      // feathers lit; he breathes slow, the copper cools to a warm glow, and his storm cloud drifts off.
      sun: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ moves: [...LS(0, k % 2 ? -1 : -2), ...RS(0, k % 2 ? -1 : -2)], band: k % 2 ? 0 : -1, lean: k % 2 ? -1 : 0,
        head: [0, -1], blink: 1, recolor: { w: "#ffffff", Y: "#5a5966" },
        vfx: [...sunb, ["dots", "#f2d98a", 4 + k, k, 6 + k, 2 + k], ...(k < 3 ? cloud(28 + k * 4, -8 + k) : [])], ms: 900 })) },
      // Threat, in profile: his bare head flushes red, as the real bird's does; he drops into a guard,
      // the near fist up before his beak, the far one out ahead, lightning arcing between them.
      threat: { loop: true, frames: [
        { ...SNF2(24, 8, 1), band: 1, moves: SFF(3, -8), legs: [SNL(1, 0), SFL(-1, 0)], recolor: { ...HOT, ...RED }, vfx: [...fist(24, 8, 1), zig(30, 18, 35, 13, 1)], glow: 1, ms: 360 },
        { ...SNF2(24, 7, 1), band: 1, dy: -1, moves: SFF(3, -9), legs: [SNL(1, 0), SFL(-1, 0)], recolor: { ...HOT, ...RED }, fx: [["vein", 24, -6]], vfx: [...fist(24, 7, 1), zig(30, 17, 35, 12, 2, SPARK)], glow: 1, ms: 100 },
        { ...SNF2(24, 8, 1), band: 2, dx: 1, moves: SFF(3, -8), legs: [SNL(1, 0), SFL(-1, 0)], recolor: { ...HOT, ...RED }, fx: [["vein", 24, -6]], vfx: [...fist(24, 8, 1), zig(30, 19, 35, 14, 3)], glow: 1, ms: 100 },
        { ...SNF2(24, 8), band: 1, moves: SFF(3, -8), legs: [SNL(1, -2), SFL(-1, 0)], recolor: RED, vfx: fist(24, 8), ms: 220 },
        { ...SNF2(24, 8), band: 2, dy: 1, moves: SFF(3, -8), legs: [SNL(1, 0), SFL(-1, 0)], recolor: RED, vfx: [...fist(24, 8), ring(28, 6, DUST)], ms: 200 },
      ] },
      // Gaping: a vast yawn and a stretch, both fists up over his head, leaning back; a puff of thunder
      // rolls out of the open beak, then a shake.
      gape: { loop: true, frames: [
        { moves: [...LS(0, -2), ...RS(0, -2)], head: [0, -1], ms: 260 },
        { ...P(RF2(26, -4), LF2(3, -4)), head: [0, -2], band: -1, blink: 1, vfx: [...fist(26, -4), ...fist(3, -4), MOUTH], ms: 520 },
        { ...P(RF2(26, -4), LF2(3, -4)), head: [0, -2], band: -1, blink: 1, vfx: [...fist(26, -4), ...fist(3, -4), MOUTH, ["dots", "#7c7b86", 18, -5, 19, -6, 20, -6, 21, -5]], ms: 400 },
        { dx: 1, band: 1, ms: 90 }, { dx: -1, band: 1, ms: 90 }, { blink: 1, ms: 120 }, { ms: 500 },
      ] },
      // Editing, in profile: he shapes a block of stone before him with blows of his knuckles; each
      // blow a chip, a new face.
      edit: { loop: true, frames: [
        { ...S, moves: SNF(-1, -4), lean: -1, vfx: stone(31, 42, 0), ms: 220 },
        { ...SNF2(25, 33, 1), band: 1, vfx: [...fist(25, 33, 1), ...stone(31, 42, 1), ["dots", ROCK, 37, 39, 39, 37]], ms: 110 },
        { ...S, moves: SNF(-1, -4), lean: -1, vfx: stone(31, 42, 1), ms: 220 },
        { ...SNF2(25, 33, 1), band: 1, vfx: [...fist(25, 33, 1), ...stone(31, 42, 2), ["dots", ROCK, 30, 38, 29, 36], ["dots", ZAP, 32, 41]], ms: 110 },
        { ...S, vfx: stone(31, 42, 2), head: [1, 1], blink: 1, ms: 160 }, { ...S, vfx: stone(31, 42, 2), head: [1, 1], ms: 360 },
      ] },
      // Running, in profile: a charge, leaning in, the near fist pumping against the stride.
      run: { loop: true, frames: [
        { ...S, lean: 1, dy: -1, legs: [SNL(3, -3), SFL(-2, 0)], moves: SNF(2, -3), vfx: [["trail", -3, 18, 1, 18, "#55545f"], ["trail", -2, 30, 2, 30, "#55545f"]], ms: 110 },
        { ...S, lean: 1, legs: [SNL(1, -1)], vfx: [["puff", 12, 46, 2]], ms: 90 },
        { ...S, lean: 1, dy: -1, legs: [SFL(4, -3), SNL(-2, 0)], moves: SNF(-2, 1), vfx: [["trail", -3, 20, 1, 20, "#55545f"], ["trail", -2, 32, 2, 32, "#55545f"]], ms: 110 },
        { ...S, lean: 1, legs: [SFL(2, -1)], vfx: [["puff", 20, 46, 2]], ms: 90 },
      ] },
      // Flying (the take-off, before he turns into his bird), in profile: a deep crouch with the copper
      // charging, a launch that cracks the ground and throws rocks, then high with the knees tucked and
      // the shoulders up. He comes back down like a falling mountain: the ground breaks under him.
      fly: { loop: true, frames: [
        { ...S, band: 2, moves: SNF(0, 1), legs: [SNL(1, 0), SFL(-1, 0)], ms: 220 },
        { ...S, band: 3, head: [0, 1], moves: SNF(0, 2), legs: [SNL(1, 0), SFL(-1, 0)], recolor: HOT, vfx: [scrk(0), ["dots", ROCK, 10, 47, 12, 46, 27, 47, 29, 46]], ms: 180 },
        { ...S, dy: -3, moves: SSH(0, -2), vfx: [ring(18, 9, DUST), ["burst", 18, 46, 5, ZAP], ["dots", ROCK, 6, 44, 33, 43, 14, 45, 25, 44]], recolor: HOT, ms: 90 },
        { ...S, dy: -6, moves: SSH(0, -2), legs: [SNL(-1, -2), SFL(1, -2)], vfx: [["dots", ROCK, 4, 39, 35, 38, 12, 42, 27, 41], ["puff", 18, 46, 3]], ms: 110 },
        { ...S, dy: -8, moves: SSH(0, -2), legs: [SNL(-1, -4), SFL(1, -4)], vfx: [scrk(1), ["dots", ROCK, 3, 36, 36, 35]], recolor: HOT, glow: 1, ms: 220 },
      ], land: [
        { ...S, dy: -4, moves: SSH(0, -2), legs: [SNL(1, 0), SFL(-1, 0)], ms: 80 },
        { ...S, dy: 1, band: 3, moves: SNF(0, 2), legs: [SNL(1, 0), SFL(-1, 0)], vfx: [ring(18, 10, BOLT), ["burst", 18, 46, 6, ZAP], ["dots", ROCK, 3, 41, 36, 40, 8, 38, 31, 37]], recolor: HOT, glow: 1, ms: 120 },
        { ...S, band: 2, moves: SNF(0, 1), legs: [SNL(1, 0), SFL(-1, 0)], vfx: [ring(18, 14, DUST), ["puff", 5, 46, 2], ["puff", 33, 46, 2], ["dots", ROCK, 1, 45, 38, 45]], ms: 180 },
        { ...S, band: 1, vfx: [scrk(1)], recolor: HOT, ms: 200 }, { ms: 600 },
      ] },
    });
    // The clips the island gained last, his own as well.
    const AMBER = "#ffb347", SWEAT = "#8ab4ff", SIREN = "#ff4a5a", COP = "#3a6aff", GREEN = "#7ad86a";
    const COLD = { c: "#4a3a30", z: "#4a3a30", Q: "#4a3a30" }; // the copper gone dark: no thunder in him
    const boulder = (x, y) => pix(x, y, ["..dddd..", ".dDDddd.", "dDdddddd", "ddddddDd", ".dddddd."], { d: ROCK, D: "#a4a4ae" });
    const rain = (x0, x1, y, k) => ["dots", "#7cc4ff", ...Array.from({ length: Math.floor((x1 - x0) / 3) }, (_, i) => [x0 + i * 3 + (k % 2), y + ((i + k) % 3)]).flat()];
    const BUSH = { g: "#3a6a2a", G: "#5a9a3a", H: "#8ac45a", b: "#5a3a1a" };
    const bush = (x, y, k) => pix(x, y, [".gGg.gg..", "gGHGgGHg.", "gGGgHGGgg", ".gGGgGHGg", "gGgGGgGg.", ".gg.bgg..", "....b...."].map((r) => (k ? r.split("").reverse().join("") : r)), BUSH);
    // His crew on the mountain beside him: Tinder, a condor chick with a spark for a crest, hopping on a
    // rock; a mountain goat butting a boulder; a stormling, a cloud no bigger than a sheep, raining on a sprout.
    const CHICK = { k: "#1d1d22", K: "#3a3a44", w: "#f5f5f5", h: "#efa27a", H: "#e8894a", p: "#e9d6b0", e: "#1a1410", y: BOLT, Y: ZAP };
    const chick = (x, f) => pix(x, f % 2 ? 31 : 32, [
      "...yY...", "..YyY...", "..hHHh..", ".hHeHHpp", ".hHHHhp.", "..kkkk..", ".kKKKKk.", "kKwwKKKk", "kKwKKKkk", ".kKKKkk.", "..k..k..", ".kk.kk..",
    ], CHICK);
    const GOAT = { w: "#e8e4d8", W: "#c4bca8", D: "#9a9080", h: "#7a6a50", k: "#2a2420", e: "#1a1410", b: "#d8d0bc" };
    const goat = (x, f) => pix(x - (f % 4 === 2 ? 2 : 0), 33, [
      "hh.hh.........", ".hhh..........", ".wwwb.........", "wweww.........", "wwww.wwwwwwww.", ".bb.wWwwwwWwww", "....wWWwwwWWw.", "....wWw..wWw..", "....W.W..W.W..", "....k.k..k.k..",
    ], GOAT);
    const stormling = (x, f) => [...pix(x, 27 + (f % 2), ["..cCCc...", ".cCCCCCc.", "cCCCCCCCc", ".cCeCCeC.", "..ccccc.."], { c: "#55545f", C: "#7c7b86", e: "#ffd25a" }),
      rain(x + 1, x + 8, 33 + (f % 2), f), ...(f % 4 === 3 ? [zig(x + 4, 32, x + 5, 38, f, BOLT)] : []),
      ...pix(x + 3, 41, f % 4 < 2 ? ["g.g", ".g.", ".g.", "sss"] : [".gg", "gg.", ".g.", "sss"], { g: GREEN, s: "#5a3a1a" })];
    const crewClip = (n) => ({ loop: true, cw: Math.round(AW * 4 / 3), frames: Array.from({ length: 8 }, (_, f) => ({
      head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0, moves: f % 4 === 1 ? RA(-1, 0) : [],
      vfx: [...boulder(43, 42), ...boulder(46, 42), ...chick(44, f), ...(f % 4 === 1 ? [["dots", BOLT, 48, 28, 47, 27]] : []),
        ...(n >= 2 ? [...pix(68, 38, ["..dddd..", ".dDdddd.", "dddddDdd", "dDdddddd", ".dddddd."], { d: ROCK, D: "#a4a4ae" }), ...goat(55, f), ...(f % 4 === 2 ? [["puff", 67, 40, 1], ["dots", ROCK, 76, 39]] : [])] : []),
        ...(n === 3 ? stormling(74, f) : [])],
      fx: n >= 2 && f === 6 ? [["note", 60, 26, COPPER]] : [], ms: 240 })) });

    Object.assign(UNIQUE[NAME], {
      // Context nearly full: boulders piled on his shoulders, one more each beat, until his knees give
      // and he sweats; his copper crackles with the strain.
      heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => ({
        band: n, moves: [...LS(0, n > 1 ? 1 : 0), ...RS(0, n > 1 ? 1 : 0)], head: [0, n > 1 ? 1 : 0],
        vfx: [...[[1, 1], [31, 1], [2, -4], [30, -4]].slice(0, n + 1).flatMap(([x, y]) => boulder(x, y)), ...(n > 1 ? [["dots", SWEAT, 27, 3, 27, 5]] : []), ...(n === 3 ? [crk(n)] : [])],
        recolor: n === 3 ? HOT : {}, ms: n === 3 ? 520 : 380 })) },
      // A tool failed and the job goes on: he catches his foot on a rock, lurches, glares at it with his
      // head flushed red, and stamps it to dust.
      stumble: { loop: false, frames: [
        { vfx: boulder(26, 44), legs: [RL(2, 0)], ms: 140 },
        { lean: 2, dx: 1, head: [2, 1], legs: [RL(2, -1)], moves: [...LA(2, -3), ...RA(2, -4)], fx: [["bang", 20, -7]], vfx: [...boulder(26, 44), ["puff", 28, 46, 1]], ms: 140 },
        { lean: 1, head: [1, 1], vfx: boulder(26, 44), ms: 200 },
        { head: [1, 2], recolor: RED, vfx: boulder(26, 44), ms: 300 },
        { head: [1, 2], recolor: RED, legs: [RL(2, -4)], vfx: boulder(26, 44), ms: 160 },
        { band: 1, dy: 1, legs: [RL(2, 0)], vfx: [ring(28, 6, DUST), ["dots", ROCK, 23, 44, 33, 43, 26, 41, 31, 40]], ms: 160 }, { ms: 400 },
      ] },
      // Before he sleeps: he rubs an eye with his fist, and his own little storm cloud rolls up over him
      // and settles there, grumbling.
      yawn: { loop: false, frames: [
        { ...RF2(22, 2), head: [-1, 1], blink: 1, ms: 300 },
        { ...RF2(23, 1), head: [-1, 1], blink: 1, ms: 200 },
        { ...RF2(22, 2), head: [-1, 1], blink: 1, vfx: [...fist(22, 2), ...cloud(30, -4)], ms: 300 },
        { head: [0, -1], band: -1, blink: 1, vfx: [MOUTH, ...cloud(26, -6)], ms: 500 },
        { head: [0, 2], band: 1, blink: 1, vfx: cloud(22, -7), ms: 900 },
      ] },
      // The user stopped him: he brings his fists together before his chest, knuckle to knuckle, and the
      // copper goes dark: no more thunder.
      stopped: { loop: false, frames: [
        { ...P(RF2(20, 15), LF2(9, 15)), vfx: [...fist(20, 15), ...fist(9, 15)], ms: 200 },
        { ...P(RF2(19, 15, 1), LF2(10, 15, 1)), band: 1, fx: [["bang", 20, -7]], vfx: [...fist(19, 15, 1), ...fist(10, 15, 1), ["burst", 20, 19, 2, ZAP]], ms: 160 },
        { ...P(RF2(19, 15), LF2(10, 15)), recolor: COLD, vfx: [...fist(19, 15), ...fist(10, 15)], ms: 600 },
        { recolor: COLD, head: [0, 1], ms: 700 },
      ] },
      // Out of turns until the plan resets: arms folded, he waits under his own storm cloud; it rains on
      // him, harder and harder, and he taps a foot.
      waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({
        moves: [...LA(4, -3), ...RA(-4, -3)], legs: k % 2 ? [RL(0, -1)] : [], head: [0, k > 2 ? 1 : 0], blink: k === 5 ? 1 : 0,
        vfx: [...cloud(16, -9, k > 2), ...(k > 0 ? [rain(16, 23, -4, k), rain(14, 26, 0, k + 1)] : []), ...(k % 2 ? [] : [ring(27, 2, DUST)])], ms: 380 })) },
      // The checks passed: he leaps with both fists up; two bolts answer, and the sky over him bursts
      // like fireworks.
      celebrate: { loop: false, frames: [
        { band: 2, moves: [...LS(0, 1), ...RS(0, 1)], ms: 160 },
        { ...P(RF2(28, -6, 1), LF2(1, -6, 1)), dy: -4, head: [0, -1], vfx: [...fist(28, -6, 1), ...fist(1, -6, 1), MOUTH, zig(34, -12, 33, -6, 2), zig(6, -12, 6, -6, 3)], recolor: HOT, glow: 1, ms: 180 },
        { ...P(RF2(28, -4, 1), LF2(1, -4, 1)), dy: -2, vfx: [...fist(28, -4, 1), ...fist(1, -4, 1), ["burst", 20, -10, 6, ZAP], ["burst", 6, -12, 3, BOLT]], recolor: HOT, glow: 1, fx: [["note", 30, -8, COPPER]], ms: 200 },
        { band: 2, vfx: [ring(20, 12, ROCK), ["burst", 34, -10, 5, BOLT], ["dots", ZAP, 12, -9, 28, -12]], recolor: HOT, fx: [["star", 20, -9, GREEN]], ms: 240 },
        { vfx: [crk(0), crk(1)], recolor: HOT, ms: 300 }, { ms: 400 },
      ] },
      // The checks failed: sirens. Far too big to hide, he holds a little bush up before his face and
      // stands very still.
      cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({
        ...RF2(14, 8), recolor: COLD, blink: k === 4 ? 1 : 0, moves: LA(0, 1),
        vfx: [...fist(14, 8), ...bush(14, 1, k === 3 ? 1 : 0), ["dots", k % 2 ? SIREN : COP, 0, 0, 1, 0, 0, 1, 1, 1], ["dots", k % 2 ? COP : SIREN, 38, 0, 39, 0, 38, 1, 39, 1]],
        fx: k ? [] : [["bang", 28, -8, SIREN]], ms: 200 })) },
      // An answer about to run out of time: fist into palm, fast, sparks gone amber, his foot drumming.
      hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => (k % 2
        ? { ...P({ moves: LA(3, -5) }, RF2(10, 15, 1)), band: 1, legs: [RL(0, -1)], vfx: [...fist(10, 15, 1), ["burst", 12, 19, 3, AMBER]], recolor: { c: AMBER, z: AMBER }, fx: [B(20, -8)], ms: 140 }
        : { moves: [...LA(3, -5), ...RA(0, -3)], vfx: [ring(27, 2, DUST)], fx: [B(20, -8)], ms: 160 })) },
      // His crew at work beside him: Tinder, then the goat, then the stormling.
      crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
    });
  }
}

// The newer clips planned in his full grid: plan, subagent and web.
{
  const NAME = "Thunderfist Colossus";
  const BOLT = "#fff1a8", ZAP = "#ffd25a", SCORCH = "#3a3a44", CLOUD = "#6e6d7a", CLOUD2 = "#a4a3b0", RAIN = "#7cc4ff";
  // A lightning bolt from (x, y0) down to (x, y1), kinked every 3 px.
  const strike = (x, y0, y1) => ["dots", BOLT, ...Array.from({ length: y1 - y0 + 1 }, (_, i) => { const o = [0, 1, 2, 1][Math.floor(i / 3) % 4]; return [x + o, y0 + i, x + o + 1, y0 + i]; }).flat()];
  const SPOTS = [40, 42, 44];
  const cloud = (x, y, rain) => [...pix(x, y, ["..cCc....", ".cCCCcCc.", "cCCCCCCCc", ".ccccccc."], { c: CLOUD, C: CLOUD2 }), ...(rain ? [["dots", RAIN, x + 1, y + 5, x + 4, y + 6, x + 7, y + 5]] : [])];
  Object.assign(UNIQUE[NAME], {
    // Planning: he calls three small strikes down where the fight will be, one after another, and the
    // scorch marks stay.
    plan: { loop: true, frames: [1, 2, 3, 3].map((n, k) => ({
      head: [1, 1], recolor: { e: BOLT, E: BOLT }, glow: 1,
      vfx: [...(k < 3 ? [strike(SPOTS[n - 1], 30, 46)] : []), ["dots", SCORCH, ...SPOTS.slice(0, k < 3 ? n - 1 : 3).flatMap((x) => [x - 1, 47, x, 47, x + 1, 47])],
        ...(k < 3 ? [["dots", ZAP, SPOTS[n - 1] - 1, 47, SPOTS[n - 1] + 1, 47]] : [])],
      lamp: k < 3 ? { x: SPOTS[n - 1], y: 44, r: 10, c: "#ffd25a" } : null, ms: k === 3 ? 500 : 220,
    })) },
    // A helper: a little thundercloud comes off his fist and drifts away, raining as it goes.
    subagent: { loop: true, frames: [
      { gear: [0, -2], vfx: [["dots", BOLT, 34, 2, 36, 1]], ms: 200 },
      { vfx: cloud(32, -2, false), ms: 160 },
      { vfx: cloud(34, -5, true), ms: 160 },
      { vfx: cloud(36, -7, false), ms: 160 },
      { vfx: [...cloud(37, -8, true), strike(41, -3, 8)], lamp: { x: 43, y: 0, r: 8, c: "#ffd25a" }, ms: 160 },
      { head: [1, -1], ms: 300 },
    ] },
    // The web: the right fist goes up and a bolt leaves it for the sky; far off, the sky answers.
    web: { loop: true, frames: [
      { gear: [0, -3], ms: 200 },
      { gear: [0, -3], vfx: [strike(34, -8, 2)], lamp: { x: 34, y: -2, r: 12, c: "#ffd25a" }, recolor: { e: BOLT, E: BOLT }, glow: 1, ms: 120 },
      { gear: [0, -3], vfx: [["dots", ZAP, 34, -8, 35, -6]], ms: 200 },
      { head: [1, -1], ms: 260 },
      { head: [1, -1], vfx: [strike(43, -8, 8)], lamp: { x: 43, y: 0, r: 10, c: "#ffd25a" }, ms: 120 },
      { head: [1, -1], fx: [["star", 40, -6, BOLT]], ms: 360 },
      { ms: 200 },
    ] },
  });
}
