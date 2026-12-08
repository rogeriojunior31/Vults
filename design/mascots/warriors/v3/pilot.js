// Era V. The Drone Pilot's own clips: he hardly moves; the drone does everything. It leaves his
// shoulder and is drawn on its own wherever it flies, so it can go far past the sprite and come back.
{
  const NAME = "Drone Pilot";
  const { CY, CY2, CYD, MAG, RED, GREEN, WHITE, INK, SPARK, P, hand, bang, smoke, bits, check, ask } = TK;
  const BODY = "#30343f", ROTOR = ["#c8d0da", "#5a6472"];

  // The drone off his shoulder, and the drone drawn at (x, y): its rotors in frame k, its light in `m`.
  const NODRONE = { drop: { chars: "qQeOm", rows: [0, 4], cols: [20, 29] } };
  const drone = (x, y, k = 0, m = RED) => pix(x, y, ["qqqq.qqqq", ".Q....Q..", "mQQQeQQQ.", ".QQQQQQ..", "...O....."], { q: ROTOR[k % 2], Q: BODY, m, e: CY, O: CY });
  const AT = (x, y, k, m, more = {}) => P(NODRONE, { vfx: drone(x, y, k, m) }, more);
  const SPIN = (n) => ({ recolor: { q: ROTOR[n % 2] } });
  const LH = (x, y) => hand(6, 11, x, y, "flight", "black", { chars: "aH", rows: [12, 19], cols: [5, 6] });
  const STICK = (k) => ({ recolor: { k: k ? CY2 : "#7a8496" } });
  const VISOR = (c) => ({ recolor: { V: c } });

  // Attack: the drone goes out, drops its payload far off and comes home.
  ACTIONS[NAME] = [
    P(STICK(1), AT(24, 1, 0)),
    P(STICK(0), AT(32, 3, 1), { ms: 90 }),
    P(STICK(1), AT(40, 5, 0), { ms: 90 }),
    P(STICK(0), AT(48, 6, 1), { vfx: [["dots", INK, 52, 12, 53, 12]], ms: 90 }),
    P(AT(49, 5, 0), { vfx: [["dots", INK, 52, 19, 53, 19, 52, 20, 53, 20]], ms: 90 }),
    P(AT(48, 4, 1), { vfx: [["dots", INK, 52, 27, 53, 27, 52, 28, 53, 28]], ms: 90 }),
    P(AT(44, 3, 0), { vfx: [["burst", 53, 32, 5, "#ff8a3a"]], lamp: { x: 53, y: 32, r: 12, c: "#ff8a3a" }, ms: 100 }),
    P(AT(36, 2, 1), { vfx: [smoke(53, 31, 3)], ms: 100 }),
    P(AT(28, 1, 0), { vfx: [smoke(54, 28, 2)], ms: 100 }),
    { ...SPIN(1), ...VISOR(CY2), ms: 200 },
    { ...SPIN(0), ms: 200 },
  ];
  ACTIONS[NAME][0].ms = 140;

  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 12] }, front: { rows: [27, 35], cols: [12, 19] }, top: 21, dust: [7, 17], extra: LH(10, 17) };

  // Done: the drone flies a lap round him and lands back on his shoulder; a green check from it.
  const LAP = [[24, 6], [24, 15], [14, 18], [-1, 12], [-1, 2], [8, -4], [18, -2]];
  DONE[NAME] = [
    ...LAP.map(([x, y], k) => AT(x, y, k, k % 2 ? GREEN : RED, { ms: 90 })),
    { ...VISOR(CY2), vfx: [check(25, -3)], ms: 300 },
    { vfx: [check(25, -3, "#b8ffd8")], ms: 300 },
  ];

  // Sleep: the drone parked on his helmet, rotors stopped, both of them out.
  SLEEP[NAME] = [
    AT(8, -4, 1, "#5a2a2a", { head: [0, 1], ...VISOR("#16607a"), fx: [["zs", 23, -2, CYD]], ms: 1400 }),
    AT(8, -4, 1, RED, { head: [0, 1], ...VISOR("#16607a"), fx: [["zs", 23, -2, CYD], ["z", 26, -7, CY]], ms: 1400 }),
    AT(8, -4, 1, "#5a2a2a", { head: [0, 1], ...VISOR("#16607a"), ms: 700 }),
  ];

  // Approval: the drone hovers up in front of you, its light flashing red, with its own "!".
  APPROVAL[NAME] = [
    AT(23, -3, 0, RED, { vfx: [bang(33, -8, RED)], lamp: { x: 24, y: -1, r: 6, c: RED }, ms: 200 }),
    AT(23, -4, 1, WHITE, { vfx: [bang(33, -8, WHITE)], ms: 200 }),
    AT(23, -3, 0, RED, { vfx: [bang(33, -8, RED)], lamp: { x: 24, y: -1, r: 6, c: RED }, ms: 200 }),
    AT(23, -4, 1, WHITE, { vfx: [bang(33, -8, WHITE)], ms: 200 }),
  ];

  // Search: the drone up high, its camera beam sweeping the ground below.
  const sweep = (x) => [["trail", 28, -1, x, 34, CY], ["trail", 29, -1, x + 2, 34, CYD]];
  SEARCH[NAME] = [
    AT(25, -6, 0, RED, { head: [1, -1], vfx: sweep(20), ms: 200 }),
    AT(25, -6, 1, RED, { head: [1, -1], vfx: sweep(24), ms: 200 }),
    AT(25, -6, 0, RED, { head: [1, -1], vfx: sweep(29), ms: 200 }),
    AT(25, -6, 1, RED, { head: [1, -1], vfx: sweep(32), ms: 200 }),
    AT(25, -6, 0, GREEN, { head: [1, -1], vfx: [...sweep(29), ["ring", 30, 34, 2, 1, GREEN, false]], fx: [["bang", 18, -6, GREEN]], ms: 380 }),
  ];

  // Fail: the drone sputters and drops out of the air; a rotor comes off and it smokes on the ground.
  const wreck = pix(22, 32, ["..q..QQQ.", "mQQQeQQQq", ".QQQQQQ.."], { q: ROTOR[1], Q: BODY, m: "#5a2a2a", e: CYD });
  FAIL[NAME] = [
    AT(21, 1, 0, RED, { fx: [["spark", 25, -2, SPARK]], ms: 120 }),
    AT(22, 6, 1, RED, { head: [0, 1], ms: 100 }),
    AT(23, 16, 1, RED, { head: [0, 2], vfx: [["dots", ROTOR[0], 30, 10, 31, 10]], ms: 100 }),
    AT(23, 26, 1, RED, { head: [0, 3], vfx: [["dots", ROTOR[0], 32, 18, 33, 18]], ms: 100 }),
    P(NODRONE, { head: [0, 3], vfx: [...wreck, ["dots", ROTOR[0], 32, 30, 33, 30], smoke(26, 30)], ms: 400 }),
    P(NODRONE, LH(11, 4), { head: [0, 2], band: 1, vfx: [...wreck, ["dots", ROTOR[0], 32, 30, 33, 30], ["dots", "#7a8496", 26, 28, 27, 26, 26, 24]], ms: 800 }),
  ];

  // Hello: the drone waggles side to side as he waves.
  HELLO[NAME] = [
    P(LH(5, 6), AT(20, 0, 0), { head: [1, 0], ms: 140 }),
    P(LH(3, 4), AT(22, 1, 1), { head: [1, 0], ms: 140 }),
    P(LH(5, 5), AT(20, 0, 0), { head: [1, 0], ms: 140 }),
    P(LH(3, 4), AT(22, 1, 1), { head: [1, 0], ...VISOR(CY2), ms: 140 }),
    { blink: 1, ms: 140 }, { ms: 400 },
  ];

  const cup = (x, y) => [["dots", WHITE, x, y, x + 1, y, x, y + 1, x + 1, y + 1], ["dots", MAG, x + 2, y]];
  const mini = (x, y, k) => pix(x, y, ["q.q.q", ".QQQ."], { q: ROTOR[k % 2], Q: CYD });
  const WAY = [[24, 30], [30, 26], [26, 20], [31, 14]];

  UNIQUE[NAME] = {
    // Thinking: the drone circles slowly over his head while he waits.
    think: { loop: true, frames: [[2, -6], [10, -7], [18, -6], [10, -5]].map(([x, y], k) => AT(x, y, k, k % 2 ? RED : CY, { head: [0, -1], ms: 240 })) },
    // Reading: the controller's little screen, its glow on the visor.
    read: { loop: true, frames: [
      { head: [0, 1], recolor: { k: CY2, e: CY }, ms: 400 },
      { head: [0, 1], recolor: { k: CY, e: CY2 }, ...VISOR("#7ae8ff"), ms: 400 },
      { head: [0, 1], recolor: { k: CY2, e: CY }, blink: 1, ms: 160 },
    ] },
    // Asking: the drone tilts its nose at him and a "?" comes off it.
    question: { loop: true, frames: [
      AT(22, 1, 0, CY, { head: [1, 0], ms: 200 }),
      AT(22, 2, 1, CY, { head: [1, -1], vfx: [ask(30, -7)], ms: 300 }),
      AT(22, 1, 0, CY, { head: [1, -1], vfx: [ask(30, -7)], ms: 300 }),
      AT(22, 2, 1, CY, { head: [1, -1], blink: 1, vfx: [ask(30, -7)], ms: 200 }),
    ] },
    // Listening: the drone comes round to his ear and plays what it hears.
    listen: { loop: true, frames: [
      AT(0, 2, 0, CY, { head: [-1, 0], vfx: [["arc", 9, 5, 2, 150, 210, CY, 1]], ms: 220 }),
      AT(0, 3, 1, CY, { head: [-1, 0], vfx: [["arc", 9, 5, 3, 150, 210, CYD, 1]], ms: 220 }),
      AT(0, 2, 0, CY, { head: [-1, 1], ms: 300 }),
    ] },
    // Speaking: the drone hovers out in front and speaks for him through its speaker.
    speak: { loop: true, frames: [
      AT(24, 0, 0, CY, { fx: [["talk", 28, -6, CY2]], ms: 150 }),
      AT(24, 1, 1, CY, { ms: 130 }),
      AT(24, 0, 0, CY, { fx: [["talk", 28, -6, CY2]], vfx: [["arc", 33, 2, 2, -60, 60, CY, 1]], ms: 150 }),
      AT(24, 1, 1, CY, { ms: 300 }),
    ] },
    // Dancing: man and drone bob together, the drone's light running through its colours.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => AT(21, [0, 2, 0, 2][k], k, [RED, GREEN, CY, MAG][k], {
      head: [0, k % 2], dx: [0, 1, 0, -1][k], fx: k === 1 ? [["note", 4, -4, CY]] : [], ms: 200,
    })) },
    // Swallowing: the drone brings him a drink on a line; he takes it and drinks.
    swallow: { loop: false, frames: [
      AT(24, -4, 0, CY, { vfx: [["dots", "#9aa4b0", 28, 1, 28, 2, 28, 3], ...cup(27, 4)], ms: 220 }),
      AT(22, -4, 1, CY, { vfx: [["dots", "#9aa4b0", 26, 1, 26, 2, 26, 3], ...cup(25, 4)], ms: 220 }),
      P(LH(21, 8), AT(21, 0, 0), { head: [0, -1], vfx: cup(22, 6), ms: 400 }),
      P(LH(20, 10), { vfx: cup(21, 8), ms: 200 }),
      { blink: 1, ms: 200 }, { ...VISOR(CY2), ms: 300 },
    ] },
    // Preening: he wipes the visor clean; the drone's rotors blow the dust off.
    preen: { loop: false, frames: [
      P(LH(14, 4), { ms: 160 }),
      P(LH(17, 4), { ms: 160 }),
      P(LH(14, 4), { vfx: [["dots", "#c8d0da", 21, 6, 23, 7, 25, 6]], ms: 160 }),
      P(LH(17, 4), { ...SPIN(1), vfx: [["dots", "#c8d0da", 22, 6, 24, 7]], ms: 160 }),
      { ...VISOR("#7ae8ff"), fx: [["star", 18, 1, WHITE]], ms: 300 },
      { ms: 400 },
    ] },
    // Startled: the drone bolts straight up and away; he jumps; it drifts back down, sheepish.
    startle: { loop: false, frames: [
      AT(21, -4, 0, WHITE, { dy: -2, fx: [["bang", 14, -8, SPARK]], ms: 100 }),
      AT(21, -8, 1, WHITE, { dy: -1, ms: 100 }),
      P(NODRONE, { ms: 300 }),
      AT(21, -6, 0, RED, { ms: 160 }),
      AT(21, -2, 1, RED, { ms: 160 }),
      { blink: 1, ms: 160 }, { ms: 300 },
    ] },
    // Basking: leaning back in the sun with the drone hovering overhead as a little shade.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => AT(12, -6 + (k % 2), k, CY, {
      head: [-1, -1], blink: 1, vfx: [["dots", "#22262e", 13, 0, 14, 0, 15, 0, 16, 0, 17, 0]], lamp: { x: 30, y: -6, r: 12, c: "#ffe08a" }, ms: 400,
    })) },
    // Threatening: the drone out in front, a red targeting laser on you.
    threat: { loop: true, frames: [
      AT(23, -2, 0, RED, { ...VISOR(RED), vfx: [["trail", 27, 3, 34, 12, RED]], ms: 200 }),
      AT(23, -2, 1, RED, { ...VISOR(RED), vfx: [["trail", 27, 3, 34, 14, RED], ["dots", "#ff9aa4", 34, 14]], fx: [["vein", 14, -7, RED]], ms: 200 }),
      AT(23, -1, 0, RED, { ...VISOR(RED), vfx: [["trail", 27, 4, 34, 13, RED]], ms: 200 }),
    ] },
    // Gaping: he yawns and the drone sags in the air, rotors slowing.
    gape: { loop: true, frames: [
      AT(21, 1, 0, "#5a2a2a", { head: [0, -1], blink: 1, ms: 300 }),
      AT(21, 3, 1, "#5a2a2a", { head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [20, 24], dy: 1 }], vfx: [["dots", INK, 20, 6, 21, 6, 22, 6]], ms: 600 }),
      AT(21, 1, 0, RED, { blink: 1, ms: 300 }),
      { ms: 400 },
    ] },
    // Taking off: thrusters, the drone keeping station at his shoulder.
    fly: { loop: true, frames: TK.rise([9, 15]).map((f, k) => P(SPIN(k), f)) },
    // Editing: the drone flies low and draws a line on the ground with its laser.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => AT(19 + k * 3, 16, k, CY, {
      head: [1, 2], vfx: [["trail", 23 + k * 3, 21, 23 + k * 3, 32, RED], ["dots", "#ff6a7a", ...Array.from({ length: k * 3 + 1 }, (_, i) => [22 + i, 33]).flat()]], ms: 220,
    })) },
    // Planning: waypoints set on the ground one by one, the drone flying to each.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => AT(WAY[n - 1][0] - 4, WAY[n - 1][1] - 7, k, CY, {
      head: [1, 1], blink: k === 4 ? 1 : 0, vfx: [["dots", CY2, ...WAY.slice(0, n).flat()], ...WAY.slice(1, n).map(([x, y], i) => ["trail", WAY[i][0], WAY[i][1], x, y, CYD])],
      ...(k === 4 ? STICK(1) : {}), ms: k === 3 ? 420 : 260,
    })) },
    // A helper: a little second drone pops out of his pack and flies off on its own.
    subagent: { loop: true, frames: [
      { vfx: mini(1, 9, 0), ms: 160 },
      { vfx: mini(2, 4, 1), ms: 140 },
      { vfx: mini(8, -1, 0), ms: 140 },
      { vfx: mini(17, -4, 1), ms: 140 },
      { vfx: mini(28, -6, 0), ms: 140 },
      { head: [1, -1], ms: 300 },
    ] },
    // The web: the drone climbs to be a relay; the signal goes out from it and data comes down.
    web: { loop: true, frames: [
      AT(21, -2, 0, CY, { head: [0, -1], ms: 160 }),
      AT(22, -6, 1, CY, { head: [0, -1], vfx: [["arc", 26, -4, 4, -40, 40, CY, 1]], ms: 160 }),
      AT(22, -6, 0, CY, { head: [0, -1], vfx: [["arc", 26, -4, 6, -40, 40, CYD, 1]], ms: 160 }),
      AT(22, -6, 1, GREEN, { head: [0, -1], vfx: bits(25, 0, 25, 13), ms: 160 }),
      AT(22, -6, 0, GREEN, { head: [0, -1], recolor: { k: CY2, e: GREEN }, vfx: bits(25, 0, 25, 13, 1), ms: 260 }),
      AT(21, -2, 1, CY, { ms: 200 }),
    ] },
  };

  BIRDS[NAME] = TK.bird("burrovianus");
  HEADS[NAME] = { rows: [
    "..hhhh...", ".hhhhhh..", "hhhVVVV..", "hhyVVVVbb", ".hyyyyybB", "...jHj...",
  ], pal: { h: "#e6e6ec", V: "#2a90b0", y: "#f0c450", b: "#e8d8b0", B: "#a88a60", j: "#3e6468", H: "#3e6468" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
