// Era II. The Avalanche Juggernaut's own clips, every one of them here. Who he is, in every clip: the
// Himalayan vulture, the heaviest Gyps, which lives above 4,000 m, as a walking mountain: slow, patient,
// few words, never in a hurry until the mountain is. His weapon is a boulder lashed to a log; his gift
// is the snow and the rockfall: frost on his breath, snow on his shoulders, an avalanche at the end of
// every blow. Stand him still long enough and the snow settles on him and the icicles grow; when he
// must not be seen he crouches and is one more boulder under the snow. His crew is the high snow's: a
// snow-leopard cub batting at flakes, a yak calf chewing, a pika stacking its hay.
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
    head: { chars: "hHwEPpuOoGg", rows: [0, 6] }, eyes: { chars: "E", to: "w" }, glow: { E: ICE }, top: [10, -7],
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
    back: { rows: [29, 35], cols: [4, 10], chars: "lLkr" }, front: { rows: [29, 35], cols: [11, 18], chars: "lLkr" }, top: 28, dust: [6, 15],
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
  // dx -1.5 scales to -2 at his size: at -2 (-3 scaled) his left column falls out of the tile.
  FAIL[NAME] = [
    { ...swing(22.5, 10, -120), ms: 200 },
    { dy: 1, ...STUCK, vfx: [...snow(25, 33, 2), ["dots", ROCKD, 20, 34, 30, 34]], ms: 120 },
    { ...STUCK, lean: -1, dx: -1, ms: 220 },
    { ...STUCK, lean: -1, dx: -1.5, fx: [["vein", 16, -4]], ms: 200 },
    { ...STUCK, lean: -1, dx: -1, ms: 160 },
    { ...SAT, dx: -1.5, vfx: [["puff", 6, 34, 1], ["puff", 16, 34, 1]], ms: 160 },
    { ...SAT, dx: -1.5, vfx: snow(10, -6, 4), ms: 110 },
    { ...SAT, dx: -1.5, vfx: [...snow(10, 2, 5, 1)], ms: 110 },
    { ...SAT, dx: -1.5, blink: 1, vfx: [...CAP(3), ...snow(10, 6, 3)], ms: 200 },
    ...DOWN(9, 2, { ...SAT, dx: -1.5, vfx: CAP(3) }),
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
    const LL = (dx, dy) => ({ rows: [38, 47], cols: [6, 15], chars: "flLkr", dx, dy });
    const RL = (dx, dy) => ({ rows: [38, 47], cols: [16, 26], chars: "flLkr", dx, dy });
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
    const SNL = (dx, dy) => ({ rows: [38, 47], cols: [15, 27], chars: "lLkr", dx, dy });
    const SFL = (dx, dy) => ({ rows: [38, 47], cols: [6, 14], chars: "lLkr", dx, dy });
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
      // Asking: a palm held out and a slow shrug that shakes the snow off his shoulders; his head tips one
      // way and the other under a "?" of snow, a flake lands on his beak, he snorts it off and waits.
      question: { loop: true, frames: [
        { ...LD(9, 26), head: [1, 0], fx: [["ask", 15, -9, SNOW]], vfx: [...mitt(8, 25), ["dots", SNOW, 16, -2]], ms: 380 },
        { ...LD(9, 25), moves: [...LS(0, -2), ...RS(0, -2)], head: [1, 1], fx: [["ask", 15, -9, SNOW]], vfx: [...mitt(8, 24), ["dots", SNOW, 16, 5], ["dots", SNOW, 1, 7, 3, 9, 28, 7, 30, 9]], ms: 300 },
        { ...LD(9, 26), head: [-1, 0], lean: -1, fx: [["ask", 15, -9, ICE]], vfx: [...mitt(8, 25), ["dots", SNOW, 16, 12], ["dots", SNOW, 0, 13, 31, 14]], ms: 360 },
        { ...LD(9, 26), head: [-1, 0], lean: -1, blink: 1, fx: [["ask", 15, -9, SNOW]], vfx: [...mitt(8, 25), ["dots", SNOW, 16, 13]], ms: 140 },
        { ...LD(9, 26), head: [0, -1], fx: [["ask", 15, -9, SNOW]], vfx: [...mitt(8, 25), ...snow(19, 12, 1), ...fog(2)], ms: 260 },
        { ...LD(9, 26), head: [0, 0], legs: [RL(0, -1)], fx: [["ask", 15, -9, ICE]], vfx: [...mitt(8, 25)], ms: 320 },
      ] },
      // Listening: a far peak sheds its snow; he stops in mid-step, foot up, turned to the rumble, eyes cold.
      listen: { loop: true, frames: [
        { legs: [LL(0, -2)], lean: 1, head: [2, 0], vfx: PEAK(35, -6), ms: 380 },
        { legs: [LL(0, -2)], lean: 1, head: [2, 0], recolor: EYE, vfx: PEAK(35, -6, 1), ms: 240 },
        { legs: [LL(0, -2)], lean: 1, head: [2, 0], recolor: EYE, vfx: [...PEAK(35, -6, 2), ["dots", SNOWD, 34, -1, 36, 0]], ms: 240 },
        { legs: [LL(0, -2)], lean: 1, head: [2, 0], blink: 1, vfx: PEAK(35, -6, 3), ms: 140 },
        { lean: 0, head: [1, 0], vfx: [...PEAK(35, -6), ["dots", SNOWD, 6, 47, 24, 47]], ms: 320 },
      ] },
      // Speaking: a slow deep voice from the mountain, each word a puff of frost that drifts away; his free
      // hand weighs the words, and at the end the maul's head thumps the ground and the snow jumps.
      speak: { loop: true, frames: [
        { moves: LA(0, -3), fx: [["talk", 22, -7, SNOW]], vfx: fog(0), ms: 200 },
        { moves: LA(0, -1), band: 1, head: [0, 1], fx: [["talk", 22, -7, SNOW]], vfx: fog(2), ms: 180 },
        { ...LD(6, 16), head: [1, 0], fx: [["talk", 22, -7, ICE]], vfx: [...fog(4), ...mitt(5, 15)], ms: 220 },
        { ...LD(7, 19), head: [1, 1], fx: [["talk", 22, -7, SNOW]], vfx: [...fog(1), ...mitt(6, 18)], ms: 200 },
        { ...RH(0, -2), fx: [["talk", 22, -7, SNOW]], vfx: fog(3), ms: 160 },
        { ...RH(0, 0), dy: 1, vfx: [...snow(34, 46, 2), ...cap(1)], ms: 160 },
        { blink: 1, vfx: fog(4), ms: 110 }, { ms: 280 },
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
      // Sun: he turns his face up to it, shoulders open; the snow on him melts and drips away, the icicles
      // shrink, his breath stops smoking and his blue face warms a shade.
      sun: { loop: true, frames: [0, 1, 2, 3, 4].map((k) => ({ head: [0, k > 3 ? -1 : -2], band: k % 2 ? 0 : -1, lean: k % 2 ? 0 : -1,
        moves: k < 4 ? [...LS(0, -1), ...RS(0, -1)] : [], blink: 1,
        recolor: { S: ["#f4f6fa", "#e2e8f0", "#d0d8e4", "#b8c4d4", "#a8b4c4"][k], w: k > 2 ? "#a8c0e0" : undefined },
        vfx: [...SUNB, drip(10 + k * 3), ...(k < 3 ? [["dots", "#a8c8e8", ...[[3, 16], [7, 16], [25, 16]].slice(0, 3 - k).flatMap(([x, y]) => [x, y, x, y + 1])]] : []), ...(k < 2 ? fog(k * 2) : [])], ms: 750 })).map((f) => { if (!f.recolor.w) delete f.recolor.w; return f; }) },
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
    // The clips the island gained last, his own as well.
    const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff", GREEN = "#7ad86a";
    const icicles = (n) => ["dots", "#a8c8e8", ...[[3, 16], [7, 16], [25, 16], [29, 16], [10, 34], [22, 34]].slice(0, n).flatMap(([x, y]) => [x, y, x, y + 1])];
    const snowball = (x, y, r) => pix(x, y, r > 1 ? [".ss.", "sSSs", "sSSs", ".ss."] : ["ss", "sS"], { s: SNOWD, S: SNOW });
    // His crew in the high snow beside him: a snow-leopard cub batting at flakes, a yak calf chewing, a
    // pika stacking its hay.
    const CUB = { w: "#d8d4cc", W: "#f0ece4", k: "#3a3430", e: "#7ad8a8", p: "#e8a0a8" };
    const cub = (x, f) => pix(x, f % 4 === 1 ? 37 : 38, [
      f % 4 === 1 ? "w.w....." : ".w.w....", f % 4 === 1 ? "wWw....." : ".wWw....", "wekWw...", "WWpWw.ww", ".wkwwwwk", "..wWkwWw", "..w.w.w.", "..k.k.k.",
    ].map((r) => r), CUB);
    const YAK = { h: "#3a2a20", H: "#5a4430", w: "#e8e4d8", k: "#1a1410", e: "#0c0a08", g: GREEN };
    const yak = (x, f) => pix(x, 35, [
      "w...w.........", ".hHHh.........", "hHeHHhhhhhhh..", "hHHHHHHHHHHHh.", (f % 2 ? "kg" : "k.") + "HHHHHHHHHHHh", "..hHHHHHHHHHh.", "..hhHhhhhHhh..", "..h.h....h.h..", "..k.k....k.k..",
    ], YAK);
    const PIKA = { p: "#a8907a", P: "#c8b49a", k: "#2a1a10", y: "#d8c070", Y: "#a89040" };
    const pika = (x, f) => [...pix(x, 40, ["p..p.", "pppp.", "pkPPp", "pPPPp", ".pppp"], PIKA), ...pix(x + 5, 47 - Math.min(3, (f >> 1) + 1), ["yYy", "YyY", "yYy"].slice(0, Math.min(3, (f >> 1) + 1)), PIKA)];
    const crewClip = (n) => ({ loop: true, cw: Math.round(AW * 4 / 3), frames: Array.from({ length: 8 }, (_, f) => ({
      head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0, vfx: [...fog(f % 4),
        ...cub(44, f), ["dots", SNOW, 45 + (f % 3), 33 - (f % 4)],
        ...(n >= 2 ? yak(56, f) : []),
        ...(n === 3 ? pika(73, f) : [])],
      fx: n >= 2 && f === 6 ? [["note", 62, 28, ICE]] : [], ms: 260 })) });

    Object.assign(UNIQUE[NAME], {
      // Context nearly full: the snow piles up on him, on his helm, his shoulders, his arms, and he sinks
      // under the weight of it, breathing hard.
      heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => ({ ...SINK(n), head: [0, n > 1 ? 1 : 0],
        vfx: [...cap(Math.min(3, n + 1)), fall(20 + n, 5 + n * 2), ...fog(n), ...(n === 3 ? [icicles(4)] : [])], ms: n === 3 ? 520 : 380 })) },
      // A tool failed and the job goes on: his foot goes out on a patch of ice, he catches himself on the
      // maul, snow shaken off him, and looks down at the ice, grim.
      stumble: { loop: false, frames: [
        { vfx: ice(16, 45, 0), legs: [RL(2, 0)], ms: 140 },
        { lean: -2, dx: -1, head: [-1, 1], legs: [RL(4, -2)], ...RH(0, 3), fx: [BJ], vfx: [...ice(16, 45, 0), fall(30, 9)], ms: 140 },
        { lean: -1, ...RH(0, 2), vfx: [...ice(16, 45, 0), ...snow(16, 46, 2)], ms: 200 },
        { head: [0, 2], vfx: ice(16, 45, 0), ms: 360 }, { head: [0, 2], blink: 1, vfx: ice(16, 45, 0), ms: 140 }, { vfx: fog(2), ms: 400 },
      ] },
      // Before he sleeps: a slow frosty yawn, head back, the fog rolling out; and it starts to snow.
      yawn: { loop: false, frames: [
        { vfx: fog(0), ms: 200 },
        { head: [0, -2], band: -1, blink: 1, moves: [...LS(0, -1), ...RS(0, -1)], vfx: [...fog(1), ...fog(3), ["dots", BREATH, 16, 9, 17, 8]], ms: 600 },
        { head: [0, -1], blink: 1, vfx: [...fog(4), fall(41, 4)], ms: 300 },
        { head: [0, 1], band: 1, blink: 1, vfx: [fall(42, 8), ...cap(1)], ms: 900 },
      ] },
      // The user stopped him: he sets the maul's head down on the ground before him and both hands on
      // the haft, and stands as still as the mountain; even his breath stops.
      stopped: { loop: false, frames: [
        { ...RH(0, -2), ms: 160 },
        { ...RH(0, 1), dy: 1, vfx: snow(34, 46, 3), fx: [BJ], ms: 200 },
        { ...RH(0, 1), ...LD(28, 22), head: [0, 1], ms: 700 },
        { ...RH(0, 1), ...LD(28, 22), head: [0, 1], blink: 1, ms: 160 },
        { ...RH(0, 1), ...LD(28, 22), head: [0, 1], ms: 700 },
      ] },
      // Out of turns until the plan resets: he waits as a mountain waits. Snow falls and settles on him,
      // icicles grow; now and then a breath of fog.
      waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({
        head: [0, k > 2 ? 1 : 0], blink: k === 5 ? 1 : 0, vfx: [fall(50 + k, 6), ...cap(1 + Math.floor(k / 2)), icicles(k), ...(k % 3 === 2 ? fog(1) : [])], ms: 420 })) },
      // The checks passed: he throws a great snowball high; it bursts over him and the snow comes down
      // like confetti; a laugh of fog.
      celebrate: { loop: false, frames: [
        { ...LD(6, 30, 1), band: 1, ms: 160 },
        { ...LD(2, 6, 1), head: [-1, -1], lean: -1, ms: 140 },
        { ...LD(2, 2), head: [0, -1], vfx: snowball(6, -6, 2), ms: 140 },
        { head: [0, -1], vfx: [["burst", 16, -8, 7, SNOW], ...fog(2)], fx: [["note", 26, -8, ICE]], ms: 200 },
        { head: [0, -1], vfx: [fall(60, 14, -8, 20), ...fog(3)], fx: [["star", 16, -8, GREEN]], ms: 260 },
        { vfx: [fall(61, 12, 10, 46)], ms: 300 }, { ms: 400 },
      ] },
      // The checks failed: sirens. He crouches down low, the head pulled in, and the snow buries him: one
      // more snowy boulder on the mountainside.
      cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...SINK(5), head: [0, 2], blink: 1,
        moves: [...LS(0, 2), ...RS(0, 2)], vfx: [...cap(3), gust(70 + (k % 2)), fall(80 + k, 10, -4, 40)],
        recolor: { a: "#c8d0dc", A: "#a8b0bc", d: "#8890a0", f: SNOWD, F: SNOW },
        fx: k ? [] : [["bang", 15, -8, SIREN]], ms: 200 })).map((f, k) => ({ ...f, vfx: [...f.vfx, ["dots", k % 2 ? SIREN : COP, 0, -2, 1, -2, 0, -1, 1, -1], ["dots", k % 2 ? COP : SIREN, 38, -2, 39, -2, 38, -1, 39, -1]] })) },
      // An answer about to run out of time: the mountain rumbles; snow and rocks come down round him, and
      // he stamps, his eyes gone amber.
      hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ legs: k % 2 ? [RL(0, -2)] : [], dy: k % 2 ? 0 : 1, recolor: { E: AMBER },
        vfx: [fall(90 + k, 8), ["dots", ROCK, 4 + k * 7, -3 + k * 5, 33 - k * 6, 2 + k * 4], ...(k % 2 ? [] : snow(21, 46, 2))], fx: [B(15, -8)], ms: 180 })) },
      // His crew in the snow beside him: the leopard cub, then the yak calf, then the pika.
      crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
    });
    // His wings. Under the armour he is still the great bird: folded wings that hang to his knees, bare
    // grey legs and talons. Here the wings open, drawn under him (under: a picture beneath the body), so
    // his horns and shoulders stay in front of them: raised and spread in the sun, as the real bird
    // sunbathes after a cold night; mantled in a threat; lifted in the roar; beating in the take-off.
    const WINGC = { W: "#22180f", Y: "#3e2e20", y: "#6e553c", v: "#8e7356", S: SNOW, s: SNOWD };
    // A wing as rows: the leading edge rises from the root (w-1, root) to the wrist (0, 0); below the
    // root the primaries hang, ragged at the tips. Snow lies on the leading edge.
    const wingRows = (w, h, root, snowy = 1) => Array.from({ length: h }, (_, y) => {
      const r = y <= root ? Math.round((y / root) * (w - 1)) : Math.max(1, w - 1 - Math.round(((y - root) * (w - 1)) / (h - root)));
      return Array.from({ length: w }, (_, x) => {
        if (x > r) return ".";
        if (y >= h - 3 && (x + y) % 2) return ".";
        const d = r - x;
        if (y <= root && d === 0) return snowy ? (y % 3 ? "S" : "s") : "v";
        if (y <= root + 1 && d <= 2) return d === 1 ? "v" : "y";
        return x % 2 ? "Y" : "W";
      }).join("");
    });
    const flip = (rows) => rows.map((r) => [...r].reverse().join(""));
    // Front: both wings up and out behind the horns. open 2 is spread to the full, 1 is half (mantled).
    const WF = (open, snowy = 1) => {
      const rows = open > 1 ? wingRows(12, 30, 9, snowy) : wingRows(10, 22, 7, snowy);
      const y0 = open > 1 ? -8 : -2;
      return [...pix(-2, y0, rows, WINGC), ...pix(open > 1 ? 22 : 24, y0, flip(rows), WINGC)];
    };
    // Front, one wing: the left, lifted to wave.
    const WL = (open) => pix(-2, open > 1 ? -8 : -2, open > 1 ? wingRows(12, 30, 9) : wingRows(10, 22, 7), WINGC);
    // Profile: the near wing raised up and back over his back (up 2), or swept down (down: 1).
    const WS = (up) => (up ? pix(-2, up > 1 ? -8 : -3, up > 1 ? wingRows(16, 34, 15) : wingRows(13, 26, 10), WINGC)
      : pix(-2, 12, ["......WW", ".....WYW", "....WYWY", "...WYWYW", "..WYWYWY", ".WYWYWYW", "WYWYWYW.", "WYWYWY..", "W.W.W...", "W.W....."], WINGC));
    // The folded wings move as one: a shrug lifts their tips; in profile the folded wing on his back.
    const FW = (dx, dy) => [{ rows: [29, 40], cols: [0, 6], chars: "WY", dx, dy }, { rows: [29, 40], cols: [25, 31], chars: "WY", dx: -dx, dy }];
    const SFW = (dx, dy) => [{ rows: [14, 40], cols: [0, 8], chars: "WY", dx, dy }];
    // Snow shaken off the wings.
    const wsnow = (s, side) => ["dots", SNOW, ...Array.from({ length: 8 }, (_, k) => [Math.round(h01(k, s) * (side ? 16 : 46)) - 4, Math.round(h01(s, k + 1) * 14) - 8]).flat()];
    const withUnder = (f, under) => ({ ...f, under: [...(f.under ?? []), ...under] });

    // Idle: the old idle, and now and then a shrug of the folded wings, the snow sliding off their tips.
    IDLE[NAME] = idleOf([
      { band: -1, vfx: fog(0), ms: 320 }, { vfx: fog(2), ms: 300 }, { vfx: fog(4), ms: 240 },
      { ...RH(0, -2), ms: 200 }, { ...RH(0, 0), dy: 1, vfx: snow(34, 46, 1), ms: 120 },
      { vfx: [["dots", SNOW, 16, -4]], ms: 240 }, { vfx: [["dots", SNOW, 16, 4]], ms: 240 },
      { head: [0, 1], vfx: [["dots", SNOW, 16, 13]], ms: 360 }, { head: [0, 1], blink: 1, vfx: [["dots", SNOW, 16, 13]], ms: 140 },
      { head: [1, -1], vfx: [...snow(19, 12, 1), ...fog(2)], ms: 200 },
      { moves: [...FW(-1, -2), ...LS(0, -1), ...RS(0, -1)], band: -1, ms: 180 },
      { moves: [...FW(-1, -1)], vfx: [["dots", SNOW, 0, 38, 2, 40, 30, 38, 28, 41]], ms: 140 },
      { vfx: [["dots", SNOWD, 0, 44, 30, 45]], ms: 200 },
      { moves: LS(0, -1), lean: -1, legs: [RL(0, -1)], ms: 260 }, { lean: 1, moves: RS(0, -1), legs: [LL(0, -1)], ms: 260 },
    ]);

    // Avalanche: as he heaves the boulder up, the wing on his back flares open with it; it sweeps down
    // with the blow and folds again as the snow rolls away.
    ACTIONS[NAME] = ACTIONS[NAME].map((f, i) => (i < 2 ? withUnder(f, [...WS(2), ...(i ? [wsnow(3, 1)] : [])])
      : i === 2 ? withUnder(f, WS(1))
      : i === 3 ? withUnder(f, WS(0)) : f));

    // Done: the wings come up wide behind the roar.
    DONE[NAME] = DONE[NAME].map((f, i) => (i === 4 || i === 5 ? withUnder({ ...f, moves: [...(f.moves ?? []), ...FW(0, 30)] }, WF(2)) : i === 6 ? withUnder({ ...f, moves: [...(f.moves ?? []), ...FW(0, 30)] }, WF(1, 0)) : f));

    // Hello: the boulder up in one hand, and he waves with a wing.
    HELLO[NAME] = [
      { ...SW(30, 18, -95), ms: 160 },
      { ...SW(30, 17, -95), moves: [FW(0, 30)[0]], under: WL(1), vfx: [...snow(28, -6, 2)], ms: 220 },
      { ...SW(30, 17, -95), moves: [FW(0, 30)[0]], under: WL(2), vfx: [wsnow(4)], ms: 240 },
      { ...SW(30, 17, -95), moves: [FW(0, 30)[0]], under: WL(1), vfx: [fall(4, 5, -6, 14)], ms: 220 },
      { ...SW(30, 17, -95), moves: [FW(0, 30)[0]], under: WL(2), vfx: [fall(5, 5, 4, 28)], ms: 240 },
      { ...SW(30, 18, -95), head: [0, 2], band: 1, ms: 360 },
      { ...SW(30, 18, -95), head: [0, 1], blink: 1, ms: 120 }, { ms: 500 },
    ];

    Object.assign(UNIQUE[NAME], {
      // Sun: he spreads both wings wide and turns his face up to it, as the real bird does to warm
      // itself after a night in the snow; the snow on him and on his wings melts and drips away.
      sun: { loop: true, frames: UNIQUE[NAME].sun.frames.map((f, k) => withUnder({ ...f, moves: [...(f.moves ?? []), ...FW(0, 30)] },
        [...WF(2, k < 2 ? 1 : 0), ...(k < 4 ? [["dots", "#a8c8e8", -1, 4 + k * 4, 41, 5 + k * 4]] : [])])) },
      // Threat: the wings mantled, half open behind him; the boulder up, eyes like ice, frost off the beak.
      threat: { loop: true, frames: UNIQUE[NAME].threat.frames.map((f) => withUnder(f, WS(1))) },
      // Preening: he opens his wings and shakes them out; the snow flies off them every way.
      preen: { loop: false, frames: UNIQUE[NAME].preen.frames.map((f, i) => (i >= 1 && i <= 4
        ? withUnder({ ...f, moves: [...(f.moves ?? []), ...FW(0, 30)], vfx: [...(f.vfx ?? []), wsnow(10 + i)] }, WF(i % 2 ? 1 : 2, 0)) : f)) },
      // Startled: the wings jerk half open.
      startle: { loop: false, frames: UNIQUE[NAME].startle.frames.map((f, i) => (i < 2 ? withUnder({ ...f, moves: [...(f.moves ?? []), ...FW(0, 30)] }, WF(1)) : f)) },
      // Flying: the take-off is a bird's now: a crouch, and the wings beat, down and up, as he heaves into
      // the air; he lands like an avalanche, wings out to break it.
      fly: { ...UNIQUE[NAME].fly,
        frames: UNIQUE[NAME].fly.frames.map((f, i) => (i < 2 ? withUnder(f, WS(1))
          : withUnder(f, i % 2 ? WS(0) : WS(2)))),
        land: UNIQUE[NAME].fly.land.map((f, i) => (i < 2 ? withUnder(f, WS(2)) : f)) },
      // The checks passed: wings up wide under the burst of snow.
      celebrate: { loop: false, frames: UNIQUE[NAME].celebrate.frames.map((f, i) => (i >= 3 && i <= 4 ? withUnder({ ...f, moves: [...(f.moves ?? []), ...FW(0, 30)] }, WF(2)) : f)) },
      // Hidden from the sirens: the wings fold round him too, and the snow takes them.
      cops: { loop: true, frames: UNIQUE[NAME].cops.frames.map((f) => ({ ...f, recolor: { ...f.recolor, W: SNOWD, Y: SNOW } })) },
    });
  }
}

// The newer clips planned in his full grid: plan, subagent and web.
{
  const NAME = "Avalanche Juggernaut";
  const ICE = "#a8e0ff", ICE2 = "#e8fffa", SNOW = "#f4f6fa", SNOWD = "#c8d0dc";
  const shard = (x, y, c = ICE) => ["dots", c, x, y, x, y + 1, x + 1, y + 1, x, y + 2];
  const ARROW = [[4, -2], [10, -4], [16, -5], [22, -4], [28, -2], [25, -5], [26, 0]];
  const BALLS = [["sS", "ss"], [".s.", "sSs", ".s."], [".ss.", "sSSs", "sSSs", ".ss."]];
  const ball = (x, r) => pix(x, 48 - BALLS[r - 1].length, BALLS[r - 1], { s: SNOWD, S: SNOW });
  Object.assign(UNIQUE[NAME], {
    // Planning: ice shards hang in the air above him, one by one, and form an arrow: that way.
    plan: { loop: true, frames: [2, 3, 4, 5, 7, 7].map((n, k) => ({
      head: [1, -1], vfx: ARROW.slice(0, n).map(([x, y], i) => shard(x, y, i === n - 1 && k < 5 ? ICE2 : ICE)),
      recolor: k === 5 ? { E: ICE2 } : {}, glow: k === 5 ? 1 : 0, ms: k === 4 ? 400 : 220,
    })) },
    // A helper: a snowball rolls off his boot and away, getting bigger as it goes.
    subagent: { loop: true, frames: [
      { head: [-1, 1], vfx: ball(12, 1), ms: 200 },
      { head: [-1, 1], vfx: ball(9, 1), ms: 160 },
      { head: [-1, 1], vfx: ball(6, 2), ms: 160 },
      { head: [-1, 1], vfx: [...ball(3, 2), ["dots", SNOWD, 8, 47, 10, 46]], ms: 160 },
      { head: [-1, 1], vfx: [...ball(0, 3), ["dots", SNOWD, 6, 47]], ms: 200 },
      { ms: 300 },
    ] },
    // The web: a plume of frost breath goes straight up as a signal; snow comes back down.
    web: { loop: true, frames: [
      { head: [0, -1], ms: 200 },
      { head: [0, -1], vfx: [["dots", ICE2, 17, -1, 18, -3, 17, -5]], ms: 140 },
      { head: [0, -1], vfx: [["dots", ICE2, 18, -3, 17, -5, 18, -7], ["dots", ICE, 17, -1, 19, -2]], ms: 140 },
      { head: [0, -1], vfx: [["burst", 18, -6, 3, ICE]], ms: 200 },
      { vfx: [["dots", SNOW, 6, -2, 14, 0, 26, -3, 32, 1, 21, 2]], ms: 220 },
      { vfx: [["dots", SNOW, 6, 2, 14, 4, 26, 1, 32, 5, 21, 6]], recolor: { E: ICE2 }, glow: 1, ms: 300 },
      { ms: 200 },
    ] },
  });
}
