// Era II. The Avalanche Juggernaut: the Himalayan vulture, the heaviest Gyps, which lives above 4,000 m,
// as a walking mountain. His weapon is a boulder lashed to a log; his gift is the snow and the
// rockfall: frost on his breath, snow on his shoulders, an avalanche at the end of every blow.
{
  // transform.js (which has hash01) loads after this file: a copy of it, for the jagged and scattered effects.
  const h01 = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
  const NAME = "Avalanche Juggernaut";
  const SNOW = "#f4f6fa", SNOWD = "#c8d0dc", ICE = "#a8e0ff", ROCK = "#7a7a84", ROCKD = "#55555e", BREATH = "#dfe8f2";
  // The maul and the hand on it: a pose takes it out of the drawing and draws it whole, turned.
  const MAUL = { chars: "xmqZMn", cols: [19, 29] };
  const HM = (hx, hy, ang) => [["limb", 22, 12, hx, hy, 4, "yak", "leather"], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "leather"]];
  const swing = (hx, hy, ang) => ({ drop: MAUL, draw: HM(hx, hy, ang) });
  // Where the boulder's middle is when the grip is at (hx, hy) and the haft points at `ang`.
  const head = (hx, hy, ang) => [Math.round(hx + 15 * Math.cos(R2(ang))), Math.round(hy + 15 * Math.sin(R2(ang)))];
  // Snow thrown up: a disc of flakes, dithered, the edge grey-blue.
  const snow = (cx, cy, r, seed = 0) => {
    const w = [], g = [];
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y);
      if (d > r + 0.3 || (x + y + seed) % 2) continue;
      (d > r * 0.6 ? g : w).push(cx + x, cy + y);
    }
    return [["dots", SNOWD, ...g], ["dots", SNOW, ...w]];
  };
  // Frost breath off the beak, drifting forward and up.
  const breath = (k) => [["dots", BREATH, 19 + k, 5 - Math.floor(k / 2), 20 + k, 4 - Math.floor(k / 2), 21 + k, 5 - Math.floor(k / 2)], ...(k > 1 ? [["dots", SNOWD, 18 + k, 3 - k / 2]] : [])];
  const flakes = (seed, n = 6, y0 = -6, y1 = 20) => ["dots", SNOW, ...Array.from({ length: n }, (_, k) => [Math.round(h01(k, seed) * 30) - 1, Math.round(y0 + h01(seed, k + 3) * (y1 - y0))]).flat()];
  // Snow settling on him in his sleep: a cap on the head, then on the shoulders.
  const CAP = (n) => [["dots", SNOW, 10, 0, 11, 0, 12, 0, ...(n > 1 ? [9, 1, 13, 0, 3, 7, 4, 7, 17, 7, 18, 7] : []), ...(n > 2 ? [1, 9, 2, 8, 19, 8, 20, 8, 21, 9] : [])]];

  WEAPONS[NAME] = { name: "maul", chars: "xmqZM", cols: [19, 29], pivot: [25.5, 21.75], angle: 90 };

  ANIM[NAME] = {
    head: { chars: "hHwEPpuO", rows: [0, 6] }, eyes: { chars: "E", to: "w" }, glow: { E: ICE }, top: [10, -7],
    gear: { chars: "xmqZMn", rows: [10, 35], cols: [19, 29] },
    // Lifts the boulder a hand's breadth and drops it: the ground jumps, snow flies off it.
    work: [
      { ms: 260 }, { gear: [0, -2], ms: 200 }, { gear: [0, 0], dy: 1, vfx: [...snow(25, 33, 2), ["dots", ROCK, 19, 33, 30, 32]], ms: 120 }, { ms: 300 },
    ],
  };

  // Avalanche: the boulder up over his head, swung down far in front of him; it lands, and a wave of
  // snow and rock rolls away across the ground and bursts.
  ACTIONS[NAME] = [
    { ...swing(22.5, 10, -120), lean: -1, ms: 240 },
    { ...swing(21.5, 9, -105), lean: -1, vfx: [["dots", SNOW, 12, -6, 17, -7]], ms: 180 },
    { ...swing(26.5, 15, -10), lean: 1, vfx: [["arc", 20, 13, 16, -110, -10, SNOW, 2]], ms: 70 },
    { ...swing(27.5, 17, 50), lean: 1, vfx: [["arc", 20, 13, 17, -40, 50, SNOWD, 2]], ms: 80 },
    { ...swing(27.5, 17, 50), lean: 1, dy: 1, vfx: [...snow(37, 32, 4), ["dots", ROCK, 33, 28, 42, 29, 30, 31]], ms: 120 },
    { ...swing(27.5, 17, 50), lean: 1, vfx: [...snow(44, 31, 4, 1), ...snow(38, 33, 2), ["dots", ROCK, 47, 33, 41, 27, 50, 30]], ms: 110 },
    { vfx: [...snow(51, 30, 5), ...snow(44, 33, 3, 1), ["dots", ROCK, 55, 33, 47, 26, 57, 28, 52, 24]], ms: 110 },
    { vfx: [...snow(57, 28, 6, 1), ...snow(50, 32, 3), ["dots", ROCKD, 61, 33, 54, 34]], ms: 160 },
    { vfx: [["dots", SNOW, 50, 20, 54, 24, 58, 18, 61, 26, 47, 28, 56, 30], ["dots", SNOWD, 56, 34, 58, 34, 60, 33]], ms: 240 },
    { ms: 400 },
  ];

  RUN[NAME] = {
    back: { rows: [29, 35], cols: [4, 10], chars: "lLk" }, front: { rows: [29, 35], cols: [11, 18], chars: "lLk" }, top: 28, dust: [6, 15],
    // He runs with the maul on his shoulder, the boulder riding behind his head.
    extra: swing(22.5, 12, -110),
  };

  // Done: he slams the maul down and the mountain answers: the ground cracks, snow bursts up all round
  // him, and he roars a long plume of frost into it.
  DONE[NAME] = [
    { gear: [0, -3], ms: 220 },
    { dy: 1, vfx: [...snow(25, 33, 3), ["dots", ROCKD, 18, 35, 31, 35, 21, 34, 29, 34]], ms: 110 },
    { vfx: [...snow(4, 30, 4), ...snow(25, 28, 5, 1), ["dots", ROCK, 12, 34, 13, 33, 14, 34]], ms: 140 },
    { head: [1, -1], vfx: [...snow(1, 24, 4, 1), ...snow(27, 22, 4), ...breath(1)], glow: 1, ms: 160 },
    { head: [1, -1], vfx: [flakes(5, 10, -4, 26), ...breath(3), ["dots", BREATH, 25, 1, 27, 0, 29, -1]], glow: 1, ms: 260 },
    { head: [1, -1], vfx: [flakes(6, 10, 0, 32), ["dots", SNOWD, 28, -2, 30, -3]], glow: 1, ms: 300 },
    { vfx: [flakes(7, 6, 10, 34)], ms: 300 },
    { ms: 500 },
  ];

  // Idle: his breath smokes in the cold, a flake lands on his beak, he blinks and snorts it off.
  IDLE[NAME] = idleOf([
    { vfx: breath(0), ms: 300 }, { vfx: breath(2), ms: 300 }, { vfx: breath(4), ms: 260 },
    { vfx: [["dots", SNOW, 19, -3]], ms: 260 }, { vfx: [["dots", SNOW, 18, 1]], ms: 260 }, { vfx: [["dots", SNOW, 17, 4]], head: [0, 1], ms: 400 },
    { blink: 1, vfx: [["dots", SNOW, 17, 4]], head: [0, 1], ms: 160 },
    { head: [1, -1], vfx: [...snow(21, 3, 1), ...breath(2)], ms: 220 },
    { vfx: breath(4), ms: 300 },
  ]);

  // Sleep: he sleeps standing, like the mountain; the snow settles on him a little more each breath.
  SLEEP[NAME] = [
    { head: [0, 1], band: 1, blink: 1, vfx: [...CAP(1), ["dots", BREATH, 19, 6]], fx: [["zs", 16, -3, ICE]], ms: 1400 },
    { head: [0, 1], blink: 1, vfx: [...CAP(2), flakes(1, 4, -5, 6)], fx: [["zs", 16, -3, ICE], ["z", 19, -8, SNOW]], ms: 1400 },
    { head: [0, 1], band: 1, blink: 1, vfx: [...CAP(3), ["dots", BREATH, 19, 6, 20, 5]], fx: [["zs", 16, -3, ICE]], ms: 1400 },
    { head: [0, 1], blink: 1, vfx: [...CAP(3), flakes(2, 4, -5, 6)], fx: [["zs", 16, -3, ICE], ["z", 19, -8, SNOW]], ms: 1400 },
  ];

  // Approval: he lifts the maul and thuds it down, thud, thud, waiting; snow jumps off the boulder.
  const BJ = ["bang", 11, -7];
  APPROVAL[NAME] = [
    { dy: -1, fx: [BJ], ms: 110 },
    { gear: [0, -2], fx: [BJ], ms: 200 },
    { fx: [BJ], dy: 1, vfx: snow(25, 26, 2), ms: 140 },
    { gear: [0, -2], fx: [BJ], ms: 200 },
    { fx: [BJ], dy: 1, vfx: snow(25, 26, 2, 1), glow: 1, ms: 140 },
    { fx: [BJ], glow: 1, ms: 600 },
    { blink: 1, fx: [BJ], ms: 120 },
  ];

  // Search: a blizzard blows past; he leans into it and peers through, his eyes cold and bright.
  const GUST = (s) => ["dots", SNOW, ...Array.from({ length: 7 }, (_, k) => [Math.round(h01(k, s) * 32) - 2, Math.round(h01(s, k) * 26) - 4]).flatMap(([x, y]) => [x, y, x + 1, y])];
  SEARCH[NAME] = [
    { head: [1, 0], recolor: { E: ICE }, vfx: [GUST(1)], ms: 220 },
    { head: [1, 0], recolor: { E: ICE }, vfx: [GUST(2)], lean: 1, ms: 220 },
    { head: [1, 0], blink: 1, vfx: [GUST(3)], lean: 1, ms: 120 },
    { recolor: { E: ICE }, vfx: [GUST(4)], ms: 220 },
    { head: [-1, 0], recolor: { E: ICE }, vfx: [GUST(5)], ms: 220 },
    { head: [-1, 0], recolor: { E: ICE }, vfx: [GUST(6)], ms: 220 },
    { ms: 300 },
  ];

  // Fail: the blow buries the boulder in the ground; he heaves, it will not come, his grip slips and he
  // lands on his back end, and the snow on the slope above lands on him.
  const STUCK = { gear: [0, 1] };
  const SAT = { ...STUCK, sink: { by: 5, keep: "xmqZMn", carry: 0 } };
  FAIL[NAME] = [
    { ...swing(22.5, 10, -120), ms: 200 },
    { dy: 1, ...STUCK, vfx: [...snow(25, 33, 2), ["dots", ROCKD, 20, 34, 30, 34]], ms: 120 },
    { ...STUCK, lean: -1, dx: -1, ms: 220 },
    { ...STUCK, lean: -1, dx: -2, fx: [["vein", 16, -4]], ms: 200 },
    { ...STUCK, lean: -1, dx: -1, ms: 160 },
    { ...SAT, dx: -2, vfx: [["puff", 6, 34, 1], ["puff", 16, 34, 1]], ms: 160 },
    { ...SAT, dx: -2, vfx: snow(10, -6, 4), ms: 110 },
    { ...SAT, dx: -2, vfx: [...snow(10, 2, 5, 1)], ms: 110 },
    { ...SAT, dx: -2, blink: 1, vfx: [...CAP(3), ...snow(10, 6, 3)], ms: 200 },
    ...DOWN(9, 2, { ...SAT, dx: -2, vfx: CAP(3) }),
  ];

  // Hello: the maul raised high in one hand, snow sliding off it, and a slow nod.
  HELLO[NAME] = [
    { ...swing(23.5, 11, -90), ms: 160 },
    { ...swing(23.5, 7, -90), vfx: snow(24, -10, 2), ms: 300 },
    { ...swing(23.5, 7, -90), vfx: [flakes(4, 5, -6, 12)], ms: 260 },
    { ...swing(23.5, 7, -90), head: [0, 1], vfx: [flakes(5, 5, 4, 26)], ms: 300 },
    { ...swing(23.5, 7, -90), head: [0, 1], blink: 1, ms: 120 },
    { ...swing(23.5, 11, -90), ms: 160 },
    { ms: 500 },
  ];

  // The rest of the island's clips, each his own.
  const ICEB = (x, y, cut) => pix(x, y, cut ? ["ii..", "iIi.", "iIIi", "iiii"] : ["iiii", "iIIi", "iIIi", "iiii"], { i: "#a8c8e8", I: "#e0f0ff" });
  const PEAK = (x, y, slide) => [...pix(x, y, ["...s...", "..sSs..", ".gsggg.", "ggggggg"], { s: SNOW, S: "#ffffff", g: "#55555e" }), ...(slide ? [["dots", SNOW, x + 5, y + 2 + slide, x + 6, y + 3 + slide]] : [])];
  const SUNB = pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" });
  UNIQUE[NAME] = {
    // Thinking: his breath freezes as he thinks; ice crystals rise from it one by one.
    think: { loop: true, frames: [
      { head: [0, 1], vfx: breath(0), ms: 400 },
      { head: [0, 1], vfx: [["dots", ICE, 16, -2]], ms: 380 },
      { head: [0, 1], vfx: [["dots", ICE, 16, -2, 18, -4]], ms: 380 },
      { head: [0, 1], vfx: [["dots", ICE, 16, -2, 18, -4], ["dots", SNOW, 20, -6, 19, -6, 21, -6, 20, -7, 20, -5]], ms: 600 },
      { head: [0, 1], blink: 1, ms: 120 },
    ] },
    // Reading: he counts the notches cut in the maul's haft, one more each time, his head bent to it.
    read: { loop: true, frames: [
      { head: [1, 1], vfx: [["dots", "#3a2614", 23, 17]], ms: 500 },
      { head: [1, 1], vfx: [["dots", "#3a2614", 23, 17, 23, 19]], ms: 500 },
      { head: [1, 2], vfx: [["dots", "#3a2614", 23, 17, 23, 19, 23, 21]], ms: 500 },
      { head: [1, 2], blink: 1, vfx: [["dots", "#3a2614", 23, 17, 23, 19, 23, 21]], ms: 120 },
      { head: [1, 1], vfx: [["dots", "#3a2614", 23, 17, 23, 19, 23, 21, 23, 23]], ms: 700 },
    ] },
    // Asking: a "?" of snow; a flake lands on the end of his beak while he waits.
    question: { loop: true, frames: [
      { head: [1, 0], fx: [["ask", 10, -8, SNOW]], vfx: [["dots", SNOW, 19, -2]], ms: 400 },
      { head: [1, 0], fx: [["ask", 10, -8, SNOW]], vfx: [["dots", SNOW, 18, 2]], ms: 400 },
      { head: [1, 0], fx: [["ask", 10, -8, ICE]], vfx: [["dots", SNOW, 18, 4]], ms: 300 },
      { head: [1, 0], fx: [["ask", 10, -8, SNOW]], blink: 1, ms: 120 },
    ] },
    // Listening: far off, a peak sheds its snow; he turns to the rumble.
    listen: { loop: true, frames: [
      { head: [1, 0], vfx: PEAK(27, 2), ms: 400 },
      { head: [1, 0], vfx: PEAK(27, 2, 1), ms: 240 },
      { head: [1, 0], vfx: [...PEAK(27, 2, 2), ["dots", SNOWD, 26, 6]], ms: 240 },
      { head: [1, 0], blink: 1, vfx: PEAK(27, 2, 3), ms: 120 },
      { head: [1, 0], vfx: PEAK(27, 2), ms: 300 },
    ] },
    // Speaking: a slow deep voice; every word is a puff of frost.
    speak: { loop: true, frames: [
      { fx: [["talk", 17, -5, SNOW]], vfx: breath(0), ms: 200 },
      { band: 1, fx: [["talk", 17, -5, SNOW]], vfx: breath(2), ms: 180 },
      { fx: [["talk", 17, -5, ICE]], vfx: breath(4), ms: 200 },
      { blink: 1, ms: 110 }, { ms: 280 },
    ] },
    // Dancing: a mountain's dance, stamp and stamp; snow jumps off his shoulders with each.
    dance: { loop: true, frames: [
      { dx: -1, vfx: [["puff", 6, 34, 1], ["dots", SNOW, 2, 6, 3, 5]], fx: [["note", 3, -6, SNOW]], ms: 240 },
      { dy: 1, band: 1, ms: 180 },
      { dx: 1, vfx: [["puff", 16, 34, 1], ["dots", SNOW, 19, 6, 20, 5]], fx: [["note", 20, -6, SNOW]], ms: 240 },
      { dy: 1, band: 1, ms: 180 },
    ] },
    // Swallowing: he eats a handful of snow off the boulder, head back, and shivers.
    swallow: { loop: false, frames: [
      { vfx: snow(20, 22, 1), ms: 240 },
      { head: [0, -1], vfx: snow(19, 6, 1), ms: 220 },
      { head: [0, -1], band: 1, ms: 240 },
      { dx: 1, ms: 70 }, { dx: -1, ms: 70 }, { dx: 1, ms: 70 }, { dx: -1, ms: 70 },
      { blink: 1, vfx: breath(1), ms: 160 }, { ms: 400 },
    ] },
    // Preening: he fluffs up and shakes the snow off, as the real bird does after a snowfall.
    preen: { loop: false, frames: [
      { band: 1, ms: 300 },
      { band: -1, dx: -1, vfx: [["dots", SNOW, 2, 5, 19, 4, 4, 3]], ms: 100 },
      { band: -1, dx: 1, recolor: { S: "#6a5038" }, vfx: [["dots", SNOW, 0, 3, 22, 2, 6, 1, 15, 0]], ms: 100 },
      { band: -1, dx: -1, recolor: { S: "#6a5038" }, vfx: [["dots", SNOW, -1, 1, 24, 0, 8, -2, 13, -3]], ms: 100 },
      { recolor: { S: "#6a5038" }, vfx: [["dots", SNOWD, -1, 6, 25, 5, 9, 2]], ms: 200 },
      { recolor: { S: "#6a5038" }, blink: 1, ms: 160 }, { recolor: { S: "#6a5038" }, ms: 500 },
    ] },
    // Startled: he jumps, and the snow on him jumps higher.
    startle: { loop: false, frames: [
      { dy: -3, fx: [["bang", 12, -8]], recolor: { E: ICE }, vfx: [["dots", SNOW, 3, 1, 5, 0, 17, 1, 19, 0]], glow: 1, ms: 120 },
      { dy: -2, fx: [["bang", 12, -8]], vfx: [["dots", SNOW, 3, -2, 6, -3, 17, -2, 20, -3]], ms: 120 },
      { fx: [["bang", 12, -8]], vfx: [["dots", SNOW, 3, 3, 6, 2, 17, 3, 20, 2]], ms: 300 },
      { blink: 1, ms: 110 }, { ms: 400 },
    ] },
    // Sun: he turns his face up to it, and the snow on his shoulders melts and drips away.
    sun: { loop: true, frames: [
      { head: [0, -1], lean: -1, blink: 1, vfx: [...SUNB, ["dots", "#a8c8e8", 3, 10, 19, 10]], ms: 800 },
      { head: [0, -1], lean: -1, blink: 1, band: 1, recolor: { S: "#b8c4d4" }, vfx: [...SUNB, ["dots", "#a8c8e8", 3, 13, 19, 12]], ms: 800 },
    ] },
    // Threat: the maul up and back, eyes like ice, a long plume of frost from the open beak.
    threat: { loop: true, frames: [
      { ...swing(22.5, 10, -120), lean: 1, recolor: { E: ICE }, vfx: breath(2), glow: 1, ms: 420 },
      { ...swing(22.5, 10, -120), lean: 1, dx: 1, recolor: { E: ICE }, fx: [["vein", 17, -5, ICE]], vfx: breath(4), glow: 1, ms: 120 },
      { ...swing(22.5, 10, -120), lean: 1, recolor: { E: ICE }, fx: [["vein", 17, -5, ICE]], vfx: [...breath(5), ["dots", BREATH, 27, 1, 29, 2]], glow: 1, ms: 360 },
    ] },
    // Gaping: a huge yawn; the breath goes up in one long column of fog.
    gape: { loop: true, frames: [
      { head: [0, -1], lean: -1, ms: 280 },
      { head: [0, -1], lean: -1, blink: 1, vfx: [["dots", BREATH, 18, 2, 18, 0, 19, -2]], ms: 420 },
      { head: [0, -1], lean: -1, blink: 1, vfx: [["dots", BREATH, 18, 0, 19, -2, 19, -4, 20, -6], ["dots", SNOWD, 20, -7]], ms: 420 },
      { band: 1, ms: 200 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Editing: he carves a block of ice with taps of the maul, chips flying, a corner off with each.
    edit: { loop: true, frames: [
      { vfx: ICEB(15, 31), ms: 220 },
      { gear: [-1, -2], vfx: ICEB(15, 31), ms: 160 },
      { gear: [-1, 0], dy: 1, vfx: [...ICEB(15, 31, 1), ["dots", "#e0f0ff", 14, 29, 13, 27, 17, 28]], ms: 120 },
      { vfx: ICEB(15, 31, 1), ms: 220 },
      { vfx: ICEB(15, 31, 1), blink: 1, ms: 120 }, { vfx: ICEB(15, 31, 1), ms: 300 },
    ] },
    // Flying (the take-off, before he turns into his bird): a heavy leap that shakes the snow off.
    fly: { loop: true, frames: [
      { band: 1, dy: 1, ms: 240 },
      { dy: -3, vfx: [...snow(10, 34, 3), ["dots", SNOW, 2, 4, 20, 3]], ms: 120 },
      { dy: -6, vfx: [["dots", SNOW, 1, 7, 21, 6]], ms: 160 },
      { dy: -7, ms: 220 }, { dy: -4, ms: 120 }, { dy: -1, ms: 90 },
      { band: 1, dy: 1, vfx: [...snow(5, 34, 2), ...snow(17, 34, 2, 1)], ms: 200 }, { ms: 500 },
    ] },
  };
  bigger(NAME);

  // Every clip from here on is written straight in his 40 x 48 grid (after bigger(), so none of it is
  // scaled). Each moves the body as well as the head: the free arm, the maul arm, a shoulder, a leg,
  // the weight from foot to foot; and each has its own reason and its own beat.
  {
    const LA = (dx, dy) => [{ rows: [16, 30], cols: [0, 6], chars: "fFbrnN", dx, dy }];
    const LS = (dx, dy) => [{ rows: [5, 15], cols: [0, 7], chars: "SIfFaA", dx, dy }, ...LA(dx, dy)];
    const RA = (dx, dy) => [{ rows: [16, 26], cols: [25, 31], chars: "fFbr", dx, dy }];
    const RS = (dx, dy) => [{ rows: [5, 15], cols: [24, 31], chars: "SIfFaA", dx, dy }, ...RA(dx, dy)];
    // The maul arm: the arm, and the hand with the maul in it (the gear), moved together.
    const RH = (dx, dy) => ({ moves: RA(dx, dy), gear: [dx, dy] });
    const LL = (dx, dy) => ({ rows: [38, 47], cols: [6, 15], chars: "flLk", dx, dy });
    const RL = (dx, dy) => ({ rows: [38, 47], cols: [16, 26], chars: "flLk", dx, dy });
    const mitt = (x, y, c) => pix(x, y, [".nn.", "nNNn", "nNNn", ".nn."], { n: "#3a2418", N: c ?? "#7e5636" });
    // The free hand out of the drawing, on a drawn arm from his left shoulder; snow in it if asked.
    const LD = (hx, hy, full) => ({ drop: [{ chars: "fFbrnN", rows: [16, 34], cols: [0, 6] }], draw: [["limb", 3, 17, hx, hy, 5, "yak", "leather"]], vfx: mitt(hx - 1, hy - 1, full ? SNOW : null) });
    const SW = (hx, hy, ang) => ({ drop: { chars: "xmqZMn", cols: [25, 39] }, draw: [["limb", 29, 16, hx, hy, 5, "yak", "leather"], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "leather"]] });
    const P = (...ps) => ps.reduce((a, p) => {
      const o = { ...a, ...p };
      for (const k of ["moves", "legs", "drop", "draw", "vfx", "fx"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
      return o;
    }, {});
    // Frost off the beak's tip (16, 12), drifting up and away.
    const fog = (k) => [["dots", BREATH, 17 + k, 13 - k, 18 + k, 12 - k, 19 + k, 13 - k], ...(k > 1 ? [["dots", SNOWD, 20 + k, 11 - k]] : [])];
    const fall = (seed, n = 7, y0 = -7, y1 = 30) => ["dots", SNOW, ...Array.from({ length: n }, (_, k) => [Math.round(h01(k, seed) * 42) - 1, Math.round(y0 + h01(seed, k + 3) * (y1 - y0))]).flat()];
    const gust = (s) => ["dots", SNOW, ...Array.from({ length: 8 }, (_, k) => [Math.round(h01(k, s) * 44) - 2, Math.round(h01(s, k) * 46) - 6]).flatMap(([x, y]) => [x, y, x + 1, y, x + 2, y])];
    const cap = (n) => [["dots", SNOW, 12, 1, 13, 1, 14, 1, 15, 1, 16, 1, 17, 1, 18, 1, 19, 1, ...(n > 1 ? [14, 0, 15, 0, 16, 0, 17, 0, 5, -1, 26, -1] : []), ...(n > 2 ? [1, 15, 2, 15, 3, 15, 4, 15, 26, 15, 27, 15, 28, 15, 29, 15] : [])]];
    const ice = (x, y, s) => pix(x, y, [["iiiii", "iIIIi", "iIIIi", "iIIIi", "iiiii"], ["iii..", "iIIi.", "iIIIi", "iIIIi", "iiiii"], ["..i..", ".iIi.", "iIIIi", ".iIi.", "iiiii"]][s], { i: "#a8c8e8", I: "#e0f0ff" });
    const drip = (y) => ["dots", "#a8c8e8", 2, y, 28, y + 1];
    const BJ = ["bang", 15, -8];
    // A crouch that leaves the maul whole: the body sinks onto the legs, the maul stays where it stands.
    const SINK = (by) => ({ sink: { by, keep: "xmqZMn", carry: 0, above: 32 } });
    const EYE = { E: ICE };
    // In profile (side: 1), facing right: the near arm lies over the slate body (a moved one leaves
    // slate behind it), the maul stands in his far hand in the front view's cells.
    const S = { side: 1 };
    const SNL = (dx, dy) => ({ rows: [38, 47], cols: [15, 27], chars: "lLk", dx, dy });
    const SFL = (dx, dy) => ({ rows: [38, 47], cols: [6, 14], chars: "lLk", dx, dy });
    const SNA = (dx, dy) => [{ rows: [16, 30], cols: [9, 15], chars: "fFbrnN", dx, dy, to: "a" }];
    const SFA = (dx, dy) => [{ rows: [17, 28], cols: [24, 32], chars: "F", dx, dy }];
    const SPA = (dx, dy) => [{ rows: [5, 15], cols: [6, 17], chars: "SIfF", dx, dy }];
    // The maul in a drawn far hand, swung over in front of him.
    const SSW = (hx, hy, ang) => ({ side: 1, drop: [{ chars: "xmqZMn", cols: [25, 39] }, { chars: "F", rows: [17, 28], cols: [24, 32] }], draw: [["limb", 22, 16, hx, hy, 5, "yak", "leather"], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "leather"]] });
    // The near hand out of the drawing on a drawn arm.
    const SND = (hx, hy) => ({ side: 1, drop: [{ chars: "fFbrnN", rows: [16, 30], cols: [9, 15], to: "a" }], draw: [["limb", 12, 16, hx, hy, 5, "yak", "leather"]], vfx: mitt(hx - 1, hy - 1) });
    // The maul arm in profile: the far arm and the maul moved together.
    const SRH = (dx, dy) => ({ side: 1, moves: SFA(dx, dy), gear: [dx, dy] });
    // Frost off the beak's tip in profile, drifting forward and up.
    const sfog = (k) => [["dots", BREATH, 27 + k, 9 - k, 28 + k, 8 - k, 29 + k, 9 - k], ...(k > 1 ? [["dots", SNOWD, 30 + k, 7 - k]] : [])];

    // Avalanche, in profile: the boulder up over his head, swung down far in front of him; it lands, and
    // a wave of snow and rock rolls away across the ground and bursts.
    ACTIONS[NAME] = [
      { ...SSW(23, 12, -125), behind: 1, lean: -1, ms: 240 },
      { ...SSW(21, 11, -120), behind: 1, lean: -1, vfx: [["dots", SNOW, 14, -6, 20, -7]], ms: 180 },
      { ...SSW(32, 18, -15), lean: 1, legs: [SNL(2, 0)], vfx: [["arc", 24, 16, 21, -110, -15, SNOW, 2]], ms: 70 },
      { ...SSW(34, 26, 50), lean: 1, legs: [SNL(2, 0)], vfx: [["arc", 24, 16, 22, -40, 50, SNOWD, 2]], ms: 80 },
      { ...SSW(34, 26, 50), lean: 1, dy: 1, legs: [SNL(2, 0)], vfx: [...snow(49, 44, 4), ["dots", ROCK, 45, 39, 56, 40, 41, 42]], ms: 120 },
      { ...SSW(34, 26, 50), lean: 1, legs: [SNL(2, 0)], vfx: [...snow(57, 43, 4, 1), ...snow(50, 45, 2), ["dots", ROCK, 61, 44, 54, 37, 65, 41]], ms: 110 },
      { ...S, legs: [SNL(1, 0)], vfx: [...snow(65, 41, 5), ...snow(57, 45, 3, 1), ["dots", ROCK, 71, 45, 61, 36, 74, 38, 67, 33]], ms: 110 },
      { ...S, vfx: [...snow(73, 38, 6, 1), ...snow(65, 43, 3), ["dots", ROCKD, 79, 45, 71, 46]], ms: 160 },
      { ...S, vfx: [["dots", SNOW, 65, 27, 71, 32, 76, 24, 80, 35, 62, 38, 74, 40], ["dots", SNOWD, 74, 46, 77, 46, 79, 45]], ms: 240 },
      { ms: 400 },
    ];


    // Idle: his breath smokes in the cold, he shifts the maul in his hand; a flake lands on his beak and
    // he snorts it off; one shoulder rolls, then the other, the weight going with it.
    IDLE[NAME] = idleOf([
      { band: -1, vfx: fog(0), ms: 320 }, { vfx: fog(2), ms: 300 }, { vfx: fog(4), ms: 240 },
      { ...RH(0, -2), ms: 200 }, { ...RH(0, 0), dy: 1, vfx: snow(34, 46, 1), ms: 120 },
      { vfx: [["dots", SNOW, 16, -4]], ms: 240 }, { vfx: [["dots", SNOW, 16, 4]], ms: 240 },
      { head: [0, 1], vfx: [["dots", SNOW, 16, 13]], ms: 360 }, { head: [0, 1], blink: 1, vfx: [["dots", SNOW, 16, 13]], ms: 140 },
      { head: [1, -1], vfx: [...snow(19, 12, 1), ...fog(2)], ms: 200 },
      { moves: LS(0, -1), lean: -1, legs: [RL(0, -1)], ms: 260 }, { lean: 1, moves: RS(0, -1), legs: [LL(0, -1)], ms: 260 },
    ]);

    // Sleep: he dozes leaning on the maul, slumped, the free arm hanging; snow settles on him, a little
    // more each breath.
    SLEEP[NAME] = [
      { lean: 1, band: 1, head: [1, 3], moves: LA(0, 1), blink: 1, vfx: [...cap(1), ["dots", BREATH, 18, 15]], fx: [["zs", 22, -4, ICE]], ms: 1400 },
      { lean: 1, ...SINK(2), head: [1, 3], moves: LA(0, 2), blink: 1, vfx: [...cap(2), fall(1, 4, -6, 10)], fx: [["zs", 22, -4, ICE], ["z", 25, -8, SNOW]], ms: 1400 },
      { lean: 1, band: 1, head: [1, 3], moves: LA(0, 1), blink: 1, vfx: [...cap(3), ["dots", BREATH, 18, 15, 19, 14]], fx: [["zs", 22, -4, ICE]], ms: 1400 },
      { lean: 1, ...SINK(2), head: [1, 3], moves: LA(0, 2), blink: 1, vfx: [...cap(3), fall(2, 4, -6, 10)], fx: [["zs", 22, -4, ICE], ["z", 25, -8, SNOW]], ms: 1400 },
    ];

    // Approval: the maul up, thud; up, thud; then a stamp of the foot while he waits.
    APPROVAL[NAME] = [
      { dy: -1, fx: [BJ], ms: 110 },
      { ...RH(0, -5), lean: 1, fx: [BJ], ms: 200 },
      { band: 1, dy: 1, fx: [BJ], vfx: [...snow(34, 46, 3), ["dots", ROCK, 28, 47, 40, 47]], ms: 130 },
      { ...RH(0, -5), lean: 1, fx: [BJ], ms: 200 },
      { band: 1, dy: 1, fx: [BJ], vfx: [...snow(34, 46, 3, 1), ["dots", ROCK, 27, 46, 41, 46]], glow: 1, ms: 130 },
      { legs: [LL(0, -2)], lean: -1, fx: [BJ], glow: 1, ms: 220 },
      { band: 1, fx: [BJ], vfx: snow(10, 47, 2), glow: 1, ms: 200 },
      { blink: 1, fx: [BJ], ms: 140 }, { fx: [BJ], ms: 400 },
    ];

    // Search, in profile: a blizzard blows past; he braces against it, his free hand shading his eyes,
    // and peers ahead into it, then back over his shoulder.
    SEARCH[NAME] = [
      { ...P(SND(22, 5), { vfx: [gust(1)] }), head: [1, 0], legs: [SNL(1, 0)], recolor: EYE, ms: 220 },
      { ...P(SND(22, 5), { vfx: [gust(2)] }), head: [1, 0], legs: [SNL(1, 0)], recolor: EYE, ms: 220 },
      { ...P(SND(22, 5), { vfx: [gust(3)] }), head: [1, 0], legs: [SNL(1, 0)], blink: 1, ms: 120 },
      { ...S, head: [-1, 0], legs: [SFL(-1, 0)], vfx: [gust(4)], recolor: EYE, ms: 240 },
      { ...S, head: [-1, 0], legs: [SFL(-1, 0)], vfx: [gust(5)], recolor: EYE, ms: 240 },
      { ...S, vfx: [gust(6)], ms: 280 },
    ];

    // Done: the maul up over his head, higher, down; the mountain answers: snow bursts up all round
    // him, and he roars a plume of frost into it, chest out, shoulders up.
    DONE[NAME] = [
      { ...SW(30, 14, -120), lean: -1, band: -1, ms: 220 },
      { ...SW(29, 12, -100), lean: -1, band: -1, vfx: [["dots", SNOW, 24, -7, 28, -6]], ms: 160 },
      { ...SINK(2), dy: 1, vfx: [...snow(34, 44, 4), ["dots", ROCKD, 24, 47, 40, 47, 27, 46, 38, 46]], ms: 110 },
      { band: 1, vfx: [...snow(6, 40, 5), ...snow(36, 36, 5, 1), ["dots", ROCK, 16, 46, 18, 45, 20, 46]], ms: 140 },
      { head: [0, -2], band: -1, moves: [...LS(0, -1), ...RS(0, -1)], recolor: EYE, vfx: [...snow(2, 30, 5, 1), ...snow(38, 28, 5), ...fog(1)], glow: 1, ms: 180 },
      { head: [0, -2], band: -1, moves: [...LS(0, -1), ...RS(0, -1)], recolor: EYE, vfx: [fall(5, 12, -6, 36), ...fog(3), ["dots", BREATH, 24, 6, 26, 5, 28, 4, 30, 3]], glow: 1, ms: 280 },
      { head: [0, -1], vfx: [fall(6, 12, 2, 44)], ms: 300 },
      { vfx: [fall(7, 7, 14, 46)], ms: 300 }, { ms: 500 },
    ];

    // Hello: the maul raised high in one hand, the other waving, snow sliding off; then a slow nod.
    HELLO[NAME] = [
      { ...SW(30, 18, -95), ms: 160 },
      { ...P(SW(30, 17, -95), LD(2, 4)), vfx: [...mitt(1, 3), ...snow(28, -6, 2)], ms: 260 },
      { ...P(SW(30, 17, -95), LD(5, 2)), vfx: [...mitt(4, 1), fall(4, 5, -6, 14)], ms: 260 },
      { ...P(SW(30, 17, -95), LD(2, 4)), vfx: [...mitt(1, 3), fall(5, 5, 4, 28)], ms: 260 },
      { ...SW(30, 18, -95), head: [0, 2], band: 1, ms: 360 },
      { ...SW(30, 18, -95), head: [0, 1], blink: 1, ms: 120 }, { ms: 500 },
    ];

    // The fail stays his; his feet now dig in as he heaves at the stuck boulder.
    FAIL[NAME] = FAIL[NAME].map((f, i) => (i === 2 || i === 4 ? { ...f, legs: [LL(-1, 0)] } : i === 3 ? { ...f, legs: [LL(-2, 0), RL(-1, 0)] } : f));

    Object.assign(UNIQUE[NAME], {
      // Thinking: he scratches his helm by a horn; ice crystals grow over his head one by one.
      think: { loop: true, frames: [
        { ...LD(9, 3), head: [1, 1], legs: [LL(0, -1)], ms: 260 },
        { ...LD(10, 2), head: [1, 1], legs: [LL(0, -1)], vfx: [...mitt(9, 1), ["dots", ICE, 24, -2]], ms: 200 },
        { ...LD(9, 3), head: [1, 1], legs: [LL(0, -1)], vfx: [...mitt(8, 2), ["dots", ICE, 24, -2, 26, -4]], ms: 200 },
        { ...LD(10, 2), head: [1, 1], legs: [LL(0, -1)], vfx: [...mitt(9, 1), ["dots", ICE, 24, -2, 26, -4], ["dots", SNOW, 28, -6, 27, -6, 29, -6, 28, -7, 28, -5]], ms: 500 },
        { head: [1, 0], blink: 1, ...RH(0, -1), ms: 140 }, { head: [1, 0], ms: 300 },
      ] },
      // Reading: the maul pulled in close; he counts the notches cut in its haft with a fingertip, one
      // more each time, his head bent to it.
      read: { loop: true, frames: [0, 1, 2, 3].map((n) => ({
        ...P({ ...RH(-3, -4) }, LD(27, 18 + 2 * n)), head: [2, 1 + (n % 2)],
        vfx: [...mitt(26, 17 + 2 * n), ["dots", "#3a2614", ...[18, 20, 22, 24].slice(0, n + 1).flatMap((y) => [31, y])]], ms: n === 3 ? 600 : 420,
      })).concat([{ ...RH(-3, -4), head: [2, 1], blink: 1, ms: 140 }]) },
      // Asking: a palm held out, a small shrug, the head tipping one way and the other under a "?" of
      // snow; a flake lands on his beak while he waits.
      question: { loop: true, frames: [
        { ...LD(9, 26), moves: [...RS(0, -1)], head: [1, 0], fx: [["ask", 15, -9, SNOW]], vfx: [...mitt(8, 25), ["dots", SNOW, 16, -2]], ms: 420 },
        { ...LD(9, 25), head: [1, 0], fx: [["ask", 15, -9, SNOW]], vfx: [...mitt(8, 24), ["dots", SNOW, 16, 6]], ms: 380 },
        { ...LD(9, 26), head: [-1, 0], lean: -1, fx: [["ask", 15, -9, ICE]], vfx: [...mitt(8, 25), ["dots", SNOW, 16, 13]], ms: 380 },
        { ...LD(9, 26), head: [-1, 0], lean: -1, blink: 1, fx: [["ask", 15, -9, SNOW]], vfx: [...mitt(8, 25), ["dots", SNOW, 16, 13]], ms: 140 },
      ] },
      // Listening: a far peak sheds its snow; he stops in mid-step, foot up, turned to the rumble, eyes cold.
      listen: { loop: true, frames: [
        { legs: [LL(0, -2)], lean: 1, head: [2, 0], vfx: PEAK(35, -6), ms: 380 },
        { legs: [LL(0, -2)], lean: 1, head: [2, 0], recolor: EYE, vfx: PEAK(35, -6, 1), ms: 240 },
        { legs: [LL(0, -2)], lean: 1, head: [2, 0], recolor: EYE, vfx: [...PEAK(35, -6, 2), ["dots", SNOWD, 34, -1, 36, 0]], ms: 240 },
        { legs: [LL(0, -2)], lean: 1, head: [2, 0], blink: 1, vfx: PEAK(35, -6, 3), ms: 140 },
        { lean: 0, head: [1, 0], vfx: [...PEAK(35, -6), ["dots", SNOWD, 6, 47, 24, 47]], ms: 320 },
      ] },
      // Speaking: a slow deep voice, each word a puff of frost; his free hand weighs the words.
      speak: { loop: true, frames: [
        { moves: LA(0, -3), fx: [["talk", 22, -7, SNOW]], vfx: fog(0), ms: 200 },
        { moves: LA(0, -1), band: 1, head: [0, 1], fx: [["talk", 22, -7, SNOW]], vfx: fog(2), ms: 180 },
        { moves: LA(0, -4), head: [1, 0], fx: [["talk", 22, -7, ICE]], vfx: fog(4), ms: 200 },
        { blink: 1, ms: 110 }, { ms: 280 },
      ] },
      // Dancing: a mountain's dance: stamp and stamp, snow jumping off him; then the maul twirled
      // round over his head.
      dance: { loop: true, frames: [
        { legs: [LL(0, -3)], ...RH(0, -4), lean: -1, fx: [["note", 4, -7, SNOW]], vfx: [["dots", SNOW, 3, 4, 5, 3]], ms: 220 },
        { band: 1, dy: 1, vfx: [...snow(10, 47, 2), ["dots", SNOW, 2, 6, 4, 5]], ms: 160 },
        { legs: [RL(0, -3)], moves: LA(0, -4), lean: 1, fx: [["note", 26, -7, SNOW]], vfx: [["dots", SNOW, 27, 4, 29, 3]], ms: 220 },
        { band: 1, dy: 1, vfx: [...snow(21, 47, 2), ["dots", SNOW, 27, 6, 29, 5]], ms: 160 },
        { ...SW(30, 16, -60), dy: -1, vfx: [["arc", 30, 16, 20, -100, -40, SNOW, 1]], ms: 140 },
        { ...SW(29, 15, -110), dy: -1, vfx: [["arc", 29, 15, 20, -160, -100, SNOW, 1]], ms: 140 },
        { ...SW(30, 16, -60), band: 1, vfx: [...snow(19, 47, 3)], ms: 160 },
      ] },
      // Swallowing: a handful of snow off his own shoulder, up to the beak, head back; he gulps and
      // shivers all over.
      swallow: { loop: false, frames: [
        { ...LD(5, 7, 1), ms: 260 },
        { ...LD(14, 12, 1), head: [0, -1], ms: 220 },
        { head: [0, -2], band: -1, vfx: [["dots", SNOWD, 15, 11, 16, 11]], ms: 240 },
        { dx: 1, moves: [...LS(0, -1)], recolor: { h: "#c8d0dc" }, ms: 70 }, { dx: -1, moves: [...RS(0, -1)], ms: 70 },
        { dx: 1, moves: [...LS(0, -1)], recolor: { h: "#c8d0dc" }, ms: 70 }, { dx: -1, moves: [...RS(0, -1)], ms: 70 },
        { blink: 1, vfx: fog(1), ms: 180 }, { ms: 400 },
      ] },
      // Preening: he fluffs up and shakes off the snow, as the real bird does after a snowfall, from his
      // head down to his shoulders; it flies off him every way.
      preen: { loop: false, frames: [
        { band: -1, moves: [...LS(0, -1), ...RS(0, -1)], ms: 300 },
        { band: -1, dx: -1, lean: -1, head: [-1, 0], moves: [...LS(0, -1), ...RS(0, -1)], vfx: [["dots", SNOW, 2, 3, 26, 2, 6, 1, 13, -3]], ms: 90 },
        { band: -1, dx: 1, lean: 1, head: [1, 0], moves: [...LS(0, -1), ...RS(0, -1)], recolor: { S: "#6a5038" }, vfx: [["dots", SNOW, -1, 1, 30, 0, 8, -3, 20, -5, 33, 6]], ms: 90 },
        { band: -1, dx: -1, lean: -1, head: [-1, 0], recolor: { S: "#6a5038" }, vfx: [["dots", SNOW, -2, -1, 34, -2, 9, -6, 22, -7, 37, 4, -2, 8]], ms: 90 },
        { dx: 1, lean: 1, head: [1, 0], recolor: { S: "#6a5038" }, vfx: [["dots", SNOWD, -2, 6, 36, 5, 11, 0, 40, 10]], ms: 90 },
        { recolor: { S: "#6a5038" }, blink: 1, ms: 160 }, { recolor: { S: "#6a5038" }, ms: 500 },
      ] },
      // Startled: he jumps, the snow on him jumps higher, the maul jerks up to guard; he lands wide.
      startle: { loop: false, frames: [
        { dy: -4, ...RH(0, -5), legs: [LL(-1, 0), RL(1, 0)], fx: [["bang", 15, -8]], recolor: EYE, vfx: [["dots", SNOW, 3, 1, 5, 0, 26, 1, 28, 0, 14, -2]], glow: 1, ms: 120 },
        { dy: -2, ...RH(0, -5), fx: [["bang", 15, -8]], vfx: [["dots", SNOW, 3, -3, 6, -4, 26, -3, 29, -4, 15, -6]], ms: 120 },
        { ...SINK(2), ...RH(0, -4), legs: [LL(-1, 0), RL(1, 0)], fx: [["bang", 15, -8]], vfx: [["dots", SNOW, 3, 4, 6, 3, 26, 4, 29, 3], ...snow(14, 47, 2)], ms: 260 },
        { ...SINK(2), ...RH(0, -4), legs: [LL(-1, 0), RL(1, 0)], head: [-1, 0], ms: 200 },
        { band: 1, ...RH(0, -2), head: [1, 0], blink: 1, ms: 200 }, { ms: 400 },
      ] },
      // Sun: he turns his face up to it, shoulders open; the snow on him melts and drips away.
      sun: { loop: true, frames: [
        { head: [0, -2], band: -1, lean: -1, moves: [...LS(0, -1), ...RS(0, -1)], blink: 1, vfx: [...SUNB, drip(10)], ms: 800 },
        { head: [0, -2], band: -1, moves: [...LS(0, -1), ...RS(0, -1)], blink: 1, recolor: { S: "#d8e0ea" }, vfx: [...SUNB, drip(13)], ms: 800 },
        { head: [0, -1], band: 0, lean: -1, blink: 1, recolor: { S: "#b8c4d4" }, vfx: [...SUNB, drip(16)], ms: 800 },
      ] },
      // Threat, in profile: the maul up and back over his shoulder, a crouch with his feet wide, eyes
      // like ice, a plume of frost off the beak.
      threat: { loop: true, frames: [
        { ...SSW(23, 12, -118), behind: 1, band: 1, legs: [SNL(1, 0), SFL(-1, 0)], recolor: EYE, vfx: sfog(2), glow: 1, ms: 380 },
        { ...SSW(23, 12, -118), behind: 1, ...SINK(2), dx: 1, legs: [SNL(1, 0), SFL(-1, 0)], recolor: EYE, fx: [["vein", 24, -7, ICE]], vfx: sfog(4), glow: 1, ms: 120 },
        { ...SSW(23, 12, -118), behind: 1, band: 1, legs: [SNL(1, -2), SFL(-1, 0)], recolor: EYE, fx: [["vein", 24, -7, ICE]], vfx: [...sfog(5), ["dots", BREATH, 34, 3, 36, 2, 38, 1]], glow: 1, ms: 220 },
        { ...SSW(23, 12, -118), behind: 1, ...SINK(2), dy: 1, legs: [SNL(1, 0), SFL(-1, 0)], recolor: EYE, vfx: snow(30, 47, 3), glow: 1, ms: 220 },
      ] },
      // Gaping: a huge yawn and a stretch, the free arm up; the breath goes up in one long column of fog.
      gape: { loop: true, frames: [
        { head: [0, -1], band: -1, moves: LS(0, -1), ms: 260 },
        { ...LD(3, -3), head: [0, -2], band: -1, lean: -1, blink: 1, vfx: [...mitt(2, -4), ["dots", BREATH, 16, 9, 16, 7, 17, 5]], ms: 420 },
        { ...LD(3, -3), head: [0, -2], band: -1, lean: -1, blink: 1, vfx: [...mitt(2, -4), ["dots", BREATH, 16, 7, 17, 5, 17, 3, 18, 1, 18, -1], ["dots", SNOWD, 18, -3]], ms: 420 },
        { dx: 1, band: 1, ms: 90 }, { dx: -1, band: 1, ms: 90 }, { blink: 1, ms: 120 }, { ms: 500 },
      ] },
      // Editing, in profile: he carves a block of ice before him with taps of the boulder; a chip with
      // each, a new shape.
      edit: { loop: true, frames: [
        { ...SRH(1, -5), lean: 1, vfx: ice(39, 42, 0), ms: 220 },
        { ...SRH(2, 0), band: 1, vfx: [...ice(39, 42, 1), ["dots", "#e0f0ff", 42, 39, 43, 37, 41, 36]], ms: 110 },
        { ...SRH(1, -5), lean: 1, vfx: ice(39, 42, 1), ms: 220 },
        { ...SRH(2, 0), band: 1, vfx: [...ice(39, 42, 2), ["dots", "#e0f0ff", 39, 38, 38, 36, 43, 40]], ms: 110 },
        { ...S, head: [1, 1], blink: 1, vfx: ice(39, 42, 2), ms: 160 }, { ...S, head: [1, 1], vfx: ice(39, 42, 2), ms: 360 },
      ] },
      // Running, in profile: the maul on his shoulder, the free arm pumping, leaning into it, snow kicked up.
      run: { loop: true, frames: [
        { ...SSW(23, 14, -118), behind: 1, lean: 1, dy: -1, legs: [SNL(3, -3), SFL(-2, 0)], moves: SNA(1, -2), vfx: [["trail", -3, 18, 1, 18, SNOWD], ["trail", -2, 30, 2, 30, SNOWD]], ms: 120 },
        { ...SSW(23, 15, -118), behind: 1, lean: 1, legs: [SNL(1, -1)], vfx: snow(12, 46, 2), ms: 100 },
        { ...SSW(23, 14, -118), behind: 1, lean: 1, dy: -1, legs: [SFL(4, -3), SNL(-2, 0)], moves: SNA(-1, 1), vfx: [["trail", -3, 20, 1, 20, SNOWD], ["trail", -2, 32, 2, 32, SNOWD]], ms: 120 },
        { ...SSW(23, 15, -118), behind: 1, lean: 1, legs: [SFL(2, -1)], vfx: snow(20, 46, 2, 1), ms: 100 },
      ] },
      // Flying (the take-off, before he turns into his bird), in profile: a deep crouch, a heave that
      // throws the snow up off the ground, then high, knees tucked, maul up, shedding snow. He lands like
      // an avalanche.
      fly: { loop: true, frames: [
        { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], moves: SNA(0, 1), ms: 240 },
        { ...S, ...SINK(3), head: [0, 1], legs: [SNL(1, 0), SFL(-1, 0)], moves: SNA(0, 2), vfx: [["dots", SNOW, 8, 47, 10, 46, 21, 47, 23, 46]], ms: 180 },
        { ...SRH(0, -4), dy: -3, moves: [...SFA(0, -4), ...SPA(0, -2)], vfx: [...snow(16, 46, 5), ["dots", ROCK, 5, 44, 30, 43]], ms: 100 },
        { ...SRH(0, -4), dy: -6, moves: [...SFA(0, -4), ...SPA(0, -2)], legs: [SNL(-1, -2), SFL(1, -2)], vfx: [...snow(16, 44, 3, 1), ["dots", SNOW, 2, 18, 30, 17]], ms: 110 },
        { ...SRH(0, -4), dy: -8, moves: [...SFA(0, -4), ...SPA(0, -2)], legs: [SNL(-1, -4), SFL(1, -4)], recolor: EYE, vfx: [fall(8, 6, 10, 40)], glow: 1, ms: 220 },
      ], land: [
        { ...SRH(0, -3), dy: -4, moves: [...SFA(0, -3), ...SPA(0, -2)], legs: [SNL(1, 0), SFL(-1, 0)], ms: 80 },
        { ...S, dy: 1, ...SINK(3), legs: [SNL(1, 0), SFL(-1, 0)], moves: SNA(0, 2), vfx: [...snow(4, 42, 6), ...snow(34, 42, 6, 1), ["dots", ROCK, 1, 46, 38, 45, 10, 44, 28, 43]], ms: 130 },
        { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], vfx: [fall(9, 14, 18, 46), ...snow(19, 46, 4)], ms: 180 },
        { ...S, band: 1, vfx: [fall(10, 8, 30, 47)], ms: 220 }, { ms: 600 },
      ] },
    });
  }
}
