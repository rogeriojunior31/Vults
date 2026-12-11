// Era V. The Drone Pilot's own clips. Who he is, in every clip: calm and dry, a man of few moves; he
// hardly stirs and the drone does everything, its light speaking for both of them (red as it flies,
// cyan when it listens, green when it is done). The drone leaves his shoulder and is drawn on its own
// wherever it goes, so it can fly far past the sprite and come back. The controller comes out only when
// he flies it by hand (action, idle, search, read, threat, edit, plan, web, fail, stumble, the crew, run,
// fly); every other clip has it clipped to his belt and the drone on its own ("bare", techno.js), and
// the clips that speak to you turn him three-quarters to you ("front"). His crew is an air team working a
// landing pad: Lug, a heavy yellow hauler drone, ferries crates from the stack to the pad; Zip, a tiny
// scout, zigzags overhead with its camera; Coo, a homing pigeon with a camera strapped on, keeps an eye
// from the top of the stack.
{
  const NAME = "Drone Pilot";
  const { CY, CY2, CYD, MAG, RED, GREEN, WHITE, INK, SPARK, AMBER, P, bang, smoke, bits, check, ask, battery } = TK;
  const BODY = "#6a7486", SHELL = "#e6e6ec", POD = "#363c48", ROTOR = ["#c8d0da", "#5a6472"], COP = "#3a6aff";
  // The controller in his hands: the page checks it is the same in every frame that shows it.
  WEAPONS[NAME] = { name: "drone controller", chars: "CkA", cols: [21, 29], pivot: [25, 15], angle: 0 };

  // His arms: a flight-suit sleeve (3 px) and a black glove; `up` shows the palm. A drawn arm takes the
  // hanging one's place.
  const arm = (sx, sy, drop) => (x, y, up) => ({ drop, draw: [["sleeve", sx, sy, x, y, "pilotS", null, 1], ["glove", x, y, "black", up]] });
  const LH = arm(6, 11, { chars: "aRH", rows: [11, 20], cols: [4, 6] });
  const RH = arm(18, 10, { chars: "aRHCkeA", rows: [10, 20], cols: [18, 29] });
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const RESTL = [5, 20], RESTR = [18, 20];
  const TAP = { rows: [27, 35], cols: [12, 19], dy: -1 };

  // The drone off his shoulder, and the drone drawn at (x, y): its rotors in frame k, its light in `m`.
  const NODRONE = { drop: { chars: "qQeOmXZ", rows: [0, 4], cols: [20, 29] } };
  const drone = (x, y, k = 0, m = RED) => pix(x, y, ["qqq...qqq", ".X.ZZZ.X.", "mQQZZZQQe", ".QQQQQQQ.", "...XOX..."], { q: ROTOR[k % 2], Q: BODY, Z: SHELL, X: POD, m, e: CY, O: CY });
  const AT = (x, y, k, m, more = {}) => P(NODRONE, { vfx: drone(x, y, k, m) }, more);
  const SPIN = (n) => ({ recolor: { q: ROTOR[n % 2] } });
  const STICK = (k) => ({ recolor: { k: k ? CY2 : "#7a8496" } });
  const VISOR = (c) => ({ recolor: { V: c } });
  const rc = (...r) => ({ recolor: Object.assign({}, ...r.map((x) => x.recolor)) });

  // A key pose: { view, lh, rh: [x, y, up], at: [x, y, k, light], ...any frame field }.
  const F = ({ view, lh, rh, at, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, at ? AT(...at) : {}, rest);
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const step = (a, b) => F({ view: a.view, at: a.at, lh: a.lh || b.lh ? mix(a.lh, b.lh, 0.5, RESTL) : undefined, rh: a.rh || b.rh ? mix(a.rh, b.rh, 0.5, RESTR) : undefined, ms: 80 });
  const keys = (loop, ks) => {
    const out = [];
    ks.forEach((k, i) => {
      const prev = i ? ks[i - 1] : loop ? ks.at(-1) : null;
      if (prev && k.in) out.push(step(prev, k));
      const { in: _n, ...pose } = k;
      out.push(F(pose));
    });
    return { loop, frames: out };
  };

  // Attack: the drone goes out, drops its payload far off and comes home.
  ACTIONS[NAME] = [
    P(STICK(1), AT(24, 1, 0), { ms: 140 }),
    P(STICK(0), AT(32, 3, 1), { ms: 90 }),
    P(STICK(1), AT(40, 5, 0), { ms: 90 }),
    P(STICK(0), AT(48, 6, 1), { vfx: [["dots", INK, 52, 12, 53, 12]], ms: 90 }),
    P(AT(49, 5, 0), { vfx: [["dots", INK, 52, 19, 53, 19, 52, 20, 53, 20]], ms: 90 }),
    P(AT(48, 4, 1), { vfx: [["dots", INK, 52, 27, 53, 27, 52, 28, 53, 28]], ms: 90 }),
    P(AT(44, 3, 0), { vfx: [["burst", 53, 32, 5, "#ff8a3a"]], lamp: { x: 53, y: 32, r: 12, c: "#ff8a3a" }, ms: 100 }),
    P(AT(36, 2, 1), { vfx: [smoke(53, 31, 3)], ms: 100 }),
    P(AT(28, 1, 0), { vfx: [smoke(54, 28, 2)], ms: 100 }),
    { ...rc(SPIN(1), VISOR(CY2)), ms: 200 },
    { ...SPIN(0), ms: 200 },
  ];

  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 12] }, front: { rows: [27, 35], cols: [12, 19] }, top: 21, dust: [7, 17], extra: LH(10, 17) };

  // Done: the drone flies a lap round him on its own and lands back on his shoulder; a green check
  // from it and a two-finger salute from him.
  const LAP = [[24, 6], [24, 15], [14, 18], [-1, 12], [-1, 2], [8, -4], [18, -2]];
  DONE[NAME] = [
    ...LAP.map(([x, y], k) => F({ view: BARE, at: [x, y, k, k % 2 ? GREEN : RED], ms: 90 })),
    F({ view: BARE, rh: [19, 5], ...VISOR(CY2), vfx: [check(25, -3)], ms: 300 }),
    F({ view: BARE, rh: [21, 4], vfx: [check(25, -3, "#b8ffd8")], ms: 300 }),
    F({ view: BARE, ms: 200 }),
  ];

  // Sleep: arms folded, the drone parked on his helmet, rotors stopped, both of them out.
  const FOLD = { lh: [15, 15], rh: [9, 15] };
  SLEEP[NAME] = [
    F({ view: BARE, ...FOLD, at: [8, -4, 1, "#5a2a2a"], head: [0, 1], ...VISOR("#16607a"), fx: [["zs", 23, -2, CYD]], ms: 1400 }),
    F({ view: BARE, ...FOLD, at: [8, -4, 1, RED], head: [0, 1], ...VISOR("#16607a"), fx: [["zs", 23, -2, CYD], ["z", 26, -7, CY]], ms: 1400 }),
    F({ view: BARE, ...FOLD, at: [8, -4, 1, "#5a2a2a"], head: [0, 1], ...VISOR("#16607a"), ms: 700 }),
  ];

  // Approval: turned to you, he points up at the drone, hovering in front of you with its light
  // flashing red and its own "!".
  APPROVAL[NAME] = [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [20, 5], at: [21, -3 - (k % 2), k, k % 2 ? WHITE : RED],
    vfx: [bang(31, -8, k % 2 ? WHITE : RED)], ...(k % 2 ? {} : { lamp: { x: 22, y: -1, r: 6, c: RED } }), ms: 200 }));

  // Search: the drone up high, flown by hand, its camera beam sweeping the ground below.
  const sweep = (x) => [["trail", 28, -1, x, 34, CY], ["trail", 29, -1, x + 2, 34, CYD]];
  SEARCH[NAME] = [
    AT(25, -6, 0, RED, { ...STICK(1), head: [1, -1], vfx: sweep(20), ms: 200 }),
    AT(25, -6, 1, RED, { ...STICK(0), head: [1, -1], vfx: sweep(24), ms: 200 }),
    AT(25, -6, 0, RED, { ...STICK(1), head: [1, -1], vfx: sweep(29), ms: 200 }),
    AT(25, -6, 1, RED, { ...STICK(0), head: [1, -1], vfx: sweep(32), ms: 200 }),
    AT(25, -6, 0, GREEN, { head: [1, -1], vfx: [...sweep(29), ["ring", 30, 34, 2, 1, GREEN, false]], fx: [["bang", 18, -6, GREEN]], ms: 380 }),
  ];

  // Fail: the drone sputters and drops out of the air; a rotor comes off and it smokes on the ground.
  const wreck = pix(22, 32, ["..q..ZZQ.", "mQQZZQQQq", ".QQQQQQX."], { q: ROTOR[1], Q: BODY, Z: "#a8a8b4", X: POD, m: "#5a2a2a", e: CYD });
  FAIL[NAME] = [
    AT(21, 1, 0, RED, { fx: [["spark", 25, -2, SPARK]], ms: 120 }),
    AT(22, 6, 1, RED, { head: [0, 1], ms: 100 }),
    AT(23, 16, 1, RED, { head: [0, 2], vfx: [["dots", ROTOR[0], 30, 10, 31, 10]], ms: 100 }),
    AT(23, 26, 1, RED, { head: [0, 3], vfx: [["dots", ROTOR[0], 32, 18, 33, 18]], ms: 100 }),
    P(NODRONE, { head: [0, 3], vfx: [...wreck, ["dots", ROTOR[0], 32, 30, 33, 30], smoke(26, 30)], ms: 400 }),
    P(NODRONE, LH(11, 5), { head: [0, 2], band: 1, vfx: [...wreck, ["dots", ROTOR[0], 32, 30, 33, 30], ["dots", "#7a8496", 26, 28, 27, 26, 26, 24]], ms: 800 }),
  ];

  // Hello: turned to you, a small wave, and the drone waggles side to side beside him.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 140 },
    { view: FRONT, lh: [4, 6, 1], at: [20, 0, 0], in: 1, ms: 160 },
    { view: FRONT, lh: [2, 5, 1], at: [22, 1, 1], ms: 160 },
    { view: FRONT, lh: [4, 6, 1], at: [20, 0, 0], ms: 160 },
    { view: FRONT, lh: [2, 5, 1], at: [22, 1, 1], ...VISOR(CY2), ms: 160 },
    { view: FRONT, in: 1, blink: 1, ms: 140 }, { view: FRONT, ms: 400 },
  ]).frames;

  const cup = (x, y) => [["dots", WHITE, x, y, x + 1, y, x, y + 1, x + 1, y + 1], ["dots", MAG, x + 2, y]];
  const WAY = [[24, 30], [30, 26], [26, 20], [31, 14]];
  const crate = (x, y) => pix(x, y, ["cccc", "cCCc", "cccc"], { c: "#a87a40", C: "#7a5028" });
  const watch = (x, y, k) => [...pix(x, y, [".www.", "wwwww", "ww.ww", "wwwww", ".www."], { w: k ? "#ff9aa4" : WHITE }), ["dots", RED, x + 2, y + 1, x + 2, y + 2, ...(k ? [x + 3, y + 2] : [x + 1, y + 2])]];
  const siren = (k) => [["dots", k ? RED : COP, 2, 2, 3, 2, 2, 3, 3, 3], ["dots", k ? COP : RED, 24, 2, 25, 2, 24, 3, 25, 3]];
  const charger = pix(22, 33, ["kkkkkkkkk", "kgkkkkkgk"], { k: "#3a3e4a", g: GREEN });

  // His crew, an air team working a landing pad: Lug, a heavy yellow hauler with six rotors, carries
  // crates on a cable from the stack to the pad; two adds Zip, a scout no bigger than a moth, zigzagging
  // overhead with its camera beam; three adds Coo, a homing pigeon with a camera strapped on, perched on
  // the stack, then off on a round of its own. The subagent clip is Lug arriving and landing on the pad.
  const LUG = { Q: "#d8a020", D: "#8a6410", e: CY };
  const lug = (x, y, k, load) => [...pix(x, y, [k ? "qq.qq.qq" : ".qq.qq.q", "DQQQQQQD", "QQQeeQQQ", ".D....D."], { ...LUG, q: ROTOR[k % 2] }),
    ...(load ? [["trail", x + 3, y + 4, x + 3, y + 6, "#9aa4b0"], ...crate(x + 2, y + 7)] : [])];
  const zip = (x, y, k) => [...pix(x, y, ["q.q", ".c."], { q: ROTOR[k % 2], c: CY }), ...(k ? [["trail", x + 1, y + 2, x + 1, y + 9, CYD]] : [])];
  const coo = (x, y, k, fly) => pix(x, y, fly ? (k ? ["g....g", "gg..gg", ".gGgk.", "..gg.."] : ["......", "..gg..", "ggGgkg", "g.gg.g"]) : ["...gg.", "..gGgo", ".gggk.", "gggg..", "..o.o."], { g: "#8a8a9a", G: "#5a9a8a", o: "#e08a50", k: INK });
  const landpad = pix(34, 34, ["yy.yy.yy", "kkkkkkkk"], { y: "#f8d040", k: "#3a3e4a" });
  const stack = [...crate(50, 32), ...crate(50, 29), ...crate(54, 32)];
  const LUGPATH = [[49, 18, 0], [49, 20, 1], [45, 17, 1], [41, 18, 1], [36, 21, 1], [36, 24, 0], [41, 16, 0], [45, 14, 0]];
  const crew = (n, f) => {
    const [lx, ly, load] = LUGPATH[f];
    const out = [...landpad, ...stack, ...lug(lx, ly, f % 2, load), ...(f >= 5 ? crate(38, 31) : [])];
    if (n >= 2) out.push(...zip([32, 36, 40, 44, 48, 52, 48, 40][f], [6, 9, 6, 9, 6, 9, 6, 9][f], f % 2));
    if (n === 3) out.push(...(f < 4 ? coo(50, 24, f % 2, false) : coo([46, 40, 46, 52][f - 4], [12, 8, 4, 14][f - 4], f % 2, true)));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => P(STICK(f % 2), {
    head: [1, -1], blink: f === 3 ? 1 : 0, vfx: crew(n, f), fx: n === 3 && f === 2 ? [["note", 54, 20, "#9aa4b0"]] : [], ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: a glove at his chin, the drone circling slowly over his head while he works it out.
    think: { loop: true, frames: [[2, -6], [10, -7], [18, -6], [10, -5]].map(([x, y], k) => F({ view: BARE, rh: [19, 8], at: [x, y, k, k % 2 ? RED : CY], head: [0, -1], ms: 240 })) },
    // Reading: the controller's little screen, its glow on the visor.
    read: { loop: true, frames: [
      { head: [0, 1], recolor: { k: CY2, e: CY }, ms: 400 },
      { head: [0, 1], recolor: { k: CY, e: CY2, V: "#7ae8ff" }, ms: 400 },
      { head: [0, 1], recolor: { k: CY2, e: CY }, blink: 1, ms: 160 },
    ] },
    // Asking: the drone tilts its nose at him with a "?", and he shrugs, both palms up.
    question: { loop: true, frames: [
      F({ view: BARE, at: [22, 1, 0, CY], head: [1, 0], ms: 200 }),
      F({ view: BARE, lh: [3, 15, 1], rh: [20, 15, 1], at: [22, 2, 1, CY], head: [1, -1], vfx: [ask(30, -7)], ms: 300 }),
      F({ view: BARE, lh: [3, 14, 1], rh: [20, 14, 1], at: [22, 1, 0, CY], head: [1, -1], vfx: [ask(30, -7)], ms: 300 }),
      F({ view: BARE, at: [22, 2, 1, CY], head: [1, -1], blink: 1, vfx: [ask(30, -7)], ms: 200 }),
    ] },
    // Listening: turned to you, a glove at the side of his helmet; the drone comes round to that side
    // and plays what it hears.
    listen: { loop: true, frames: [
      F({ view: FRONT, lh: [7, 5], at: [-2, 2, 0, CY], vfx: [["arc", 7, 5, 2, 150, 210, CY, 1]], ms: 220 }),
      F({ view: FRONT, lh: [7, 5], at: [-2, 3, 1, CY], vfx: [["arc", 7, 5, 3, 150, 210, CYD, 1]], ms: 220 }),
      F({ view: FRONT, lh: [7, 6], at: [-2, 2, 0, CY], head: [0, 1], ms: 300 }),
    ] },
    // Speaking: turned to you, the drone hovers out in front and speaks for him through its speaker.
    speak: { loop: true, frames: [
      F({ view: FRONT, at: [22, 0, 0, CY], fx: [["talk", 28, -6, CY2]], ms: 150 }),
      F({ view: FRONT, at: [22, 1, 1, CY], ms: 130 }),
      F({ view: FRONT, at: [22, 0, 0, CY], fx: [["talk", 28, -6, CY2]], vfx: [["arc", 31, 2, 2, -60, 60, CY, 1]], ms: 150 }),
      F({ view: FRONT, at: [22, 1, 1, CY], ms: 300 }),
    ] },
    // Dancing: man and drone bob together, his arms swinging low, its light running through colours.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, at: [21, [0, 2, 0, 2][k], k, [RED, GREEN, CY, MAG][k]],
      lh: [[3, 16], [6, 19], [4, 14], [6, 19]][k], rh: [[19, 19], [21, 15], [19, 19], [20, 16]][k],
      head: [0, k % 2], dx: [0, 1, 0, -1][k], fx: k === 1 ? [["note", 4, -4, CY]] : [], ms: 200 })) },
    // Swallowing (a dropped file): the drone brings him a drink on a line; he takes it and drinks.
    swallow: keys(false, [
      { view: BARE, at: [24, -4, 0, CY], vfx: [["dots", "#9aa4b0", 28, 1, 28, 2, 28, 3], ...cup(27, 4)], ms: 220 },
      { view: BARE, at: [22, -4, 1, CY], vfx: [["dots", "#9aa4b0", 26, 1, 26, 2, 26, 3], ...cup(25, 4)], ms: 220 },
      { view: BARE, rh: [21, 8], at: [21, 0, 0], head: [0, -1], vfx: cup(22, 6), ms: 400 },
      { view: BARE, rh: [20, 11], vfx: cup(21, 9), ms: 200 },
      { view: BARE, blink: 1, in: 1, ms: 200 }, { view: BARE, ...VISOR(CY2), ms: 300 },
    ]),
    // Preening: he wipes the visor clean; the drone's rotors blow the dust off.
    preen: keys(false, [
      { view: BARE, rh: [16, 5], ms: 160 },
      { view: BARE, rh: [19, 5], ms: 160 },
      { view: BARE, rh: [16, 5], vfx: [["dots", "#c8d0da", 21, 6, 23, 7, 25, 6]], ms: 160 },
      { view: BARE, rh: [19, 5], ...SPIN(1), vfx: [["dots", "#c8d0da", 22, 6, 24, 7]], ms: 160 },
      { view: BARE, ...VISOR("#7ae8ff"), fx: [["star", 18, 1, WHITE]], in: 1, ms: 300 },
      { view: BARE, ms: 400 },
    ]),
    // Startled: the drone bolts straight up and away; he jumps, gloves up; it drifts back down, sheepish.
    startle: { loop: false, frames: [
      F({ view: BARE, lh: [3, 9, 1], rh: [20, 9, 1], at: [21, -4, 0, WHITE], dy: -2, fx: [["bang", 14, -8, SPARK]], ms: 100 }),
      F({ view: BARE, lh: [3, 9, 1], rh: [20, 9, 1], at: [21, -8, 1, WHITE], dy: -1, ms: 100 }),
      F({ view: BARE, ...NODRONE, ms: 300 }),
      F({ view: BARE, at: [21, -6, 0, RED], ms: 160 }),
      F({ view: BARE, at: [21, -2, 1, RED], ms: 160 }),
      F({ view: BARE, blink: 1, ms: 160 }), F({ view: BARE, ms: 300 }),
    ] },
    // Basking: leaning back in the sun, arms folded, the drone hovering overhead as a little shade.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, ...FOLD, at: [12, -6 + (k % 2), k, CY],
      head: [-1, -1], blink: 1, vfx: [["dots", "#22262e", 13, 0, 14, 0, 15, 0, 16, 0, 17, 0]], lamp: { x: 30, y: -6, r: 12, c: "#ffe08a" }, ms: 400 })) },
    // Threatening: the drone out in front, a red targeting laser on you.
    threat: { loop: true, frames: [
      AT(23, -2, 0, RED, { ...VISOR(RED), vfx: [["trail", 27, 3, 34, 12, RED]], ms: 200 }),
      AT(23, -2, 1, RED, { ...VISOR(RED), vfx: [["trail", 27, 3, 34, 14, RED], ["dots", "#ff9aa4", 34, 14]], fx: [["vein", 14, -7, RED]], ms: 200 }),
      AT(23, -1, 0, RED, { ...VISOR(RED), vfx: [["trail", 27, 4, 34, 13, RED]], ms: 200 }),
    ] },
    // Gaping: he yawns and the drone sags in the air, rotors slowing.
    gape: { loop: true, frames: [
      F({ view: BARE, at: [21, 1, 0, "#5a2a2a"], head: [0, -1], blink: 1, ms: 300 }),
      F({ view: BARE, at: [21, 3, 1, "#5a2a2a"], head: [0, -1], blink: 1, moves: [{ chars: "Bb", rows: [7, 8], cols: [21, 26], dy: 1 }], vfx: [["dots", INK, 21, 7, 22, 7, 23, 7, 24, 7]], ms: 600 }),
      F({ view: BARE, at: [21, 1, 0, RED], blink: 1, ms: 300 }),
      F({ view: BARE, ms: 400 }),
    ] },
    // Taking off: thrusters, the drone keeping station at his shoulder.
    fly: { loop: true, frames: TK.rise([9, 15]).map((f, k) => P(SPIN(k), f)) },
    // Editing: flown by hand, the drone goes low and draws a line on the ground with its laser.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => AT(19 + k * 3, 16, k, CY, { ...STICK(k % 2),
      head: [1, 2], vfx: [["trail", 23 + k * 3, 21, 23 + k * 3, 32, RED], ["dots", "#ff6a7a", ...Array.from({ length: k * 3 + 1 }, (_, i) => [22 + i, 33]).flat()]], ms: 220,
    })) },
    // Planning: waypoints set on the ground one by one, the drone flying to each.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => AT(WAY[n - 1][0] - 4, WAY[n - 1][1] - 7, k, CY, {
      head: [1, 1], blink: k === 4 ? 1 : 0, vfx: [["dots", CY2, ...WAY.slice(0, n).flat()], ...WAY.slice(1, n).map(([x, y], i) => ["trail", WAY[i][0], WAY[i][1], x, y, CYD])],
      ...STICK(k % 2), ms: k === 3 ? 420 : 260,
    })) },
    // A helper sent: he calls it in on the controller, and Lug, the heavy hauler, comes in from far
    // off and sets down on a landing pad beside him; its light goes green. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      P(STICK(1), { head: [1, -1], vfx: [...landpad, ["arc", 26, 13, 3, -60, 60, CY, 1]], ms: 240 }),
      ...[[58, 2], [53, 6], [47, 11], [41, 17], [37, 24]].map(([x, y], k) => P(STICK(k % 2), { head: [1, k < 3 ? -1 : 0], vfx: [...landpad, ...lug(x, y, k, 0)], ms: 140 })),
      P({ head: [1, 1], vfx: [...landpad, ...lug(35, 30, 1, 0)], ms: 200 }),
      P({ head: [1, 1], ...VISOR(CY2), vfx: [...landpad, ...pix(35, 30, ["qq.qq.qq", "DQQQQQQD", "QQQggQQQ", ".D....D."], { ...LUG, q: ROTOR[1], g: GREEN })], ms: 400 }),
    ] },
    // The web: flown by hand, the drone climbs to be a relay; the signal goes out from it and data
    // comes down.
    web: { loop: true, frames: [
      AT(21, -2, 0, CY, { head: [0, -1], ms: 160 }),
      AT(22, -6, 1, CY, { head: [0, -1], vfx: [["arc", 26, -4, 4, -40, 40, CY, 1]], ms: 160 }),
      AT(22, -6, 0, CY, { head: [0, -1], vfx: [["arc", 26, -4, 6, -40, 40, CYD, 1]], ms: 160 }),
      AT(22, -6, 1, GREEN, { head: [0, -1], vfx: bits(25, 0, 25, 13), ms: 160 }),
      AT(22, -6, 0, GREEN, { head: [0, -1], recolor: { k: CY2, e: GREEN }, vfx: bits(25, 0, 25, 13, 1), ms: 260 }),
      AT(21, -2, 1, CY, { ms: 200 }),
    ] },

    // Context nearly full: turned to you, the drone strains under a crate far too big for it, sinking a
    // step at a time, its battery running into the red; he gets both gloves up under the crate to hold it off his head.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => F({ view: FRONT, lh: [6, -2 + n, 1], rh: [19, -2 + n, 1], at: [9, -8 + n, n, n >= 3 ? RED : AMBER],
      head: [0, n >= 2 ? 1 : 0], band: n >= 2 ? 1 : 0, vfx: [...pix(8, -5 + n, ["cccccccccc", "cCCCCCCCCc", "cccccccccc"], { c: "#a87a40", C: "#7a5028" }), ...battery(22, -8, n >= 2 ? 1 : 2)], ms: n === 3 ? 600 : 400 })) },
    // A tool failed and the job goes on: a gust knocks the drone sideways; he fights the sticks, it
    // wobbles, he trims it level and flies on.
    stumble: { loop: false, frames: [
      AT(22, 0, 0, RED, { ...STICK(1), ms: 140 }),
      AT(26, 2, 1, RED, { ...STICK(0), vfx: [["dots", "#c8d0da", 14, 0, 17, 1, 20, 0]], fx: [["bang", 14, -6, AMBER]], ms: 120 }),
      AT(24, -1, 0, RED, { ...STICK(1), head: [1, 0], ms: 100 }),
      AT(27, 1, 1, RED, { ...STICK(0), ms: 100 }),
      AT(23, 0, 0, RED, { ...STICK(1), ms: 120 }),
      AT(25, 0, 1, CY, { ...rc(STICK(0), VISOR(CY2)), ms: 200 }),
      { ...SPIN(0), ms: 400 },
    ] },
    // Before he sleeps: a stretch, both arms up, the jaw open; the drone lands on his helmet, its rotors
    // run down, and he folds his arms.
    yawn: keys(false, [
      { view: BARE, ms: 160 },
      { view: BARE, lh: [3, 2], rh: [21, 2], at: [21, -2, 0, RED], head: [0, -1], in: 1, moves: [{ chars: "Bb", rows: [7, 8], cols: [21, 26], dy: 1 }], vfx: [["dots", INK, 21, 7, 22, 7, 23, 7, 24, 7]], ms: 600 },
      { view: BARE, lh: [3, 2], rh: [21, 2], at: [14, -5, 1, RED], head: [0, -1], ms: 300 },
      { view: BARE, ...FOLD, at: [8, -4, 1, "#5a2a2a"], in: 1, ms: 300 },
      { view: BARE, ...FOLD, at: [8, -4, 1, "#5a2a2a"], head: [0, 1], ...VISOR("#16607a"), ms: 900 },
    ]),
    // The user stopped him: turned to you, a raised palm, and the drone freezes in the air, its light
    // amber; one nod.
    stopped: keys(false, [
      { view: FRONT, at: [22, 0, 0, RED], ms: 100 },
      { view: FRONT, lh: [3, 8, 1], at: [22, 0, 0, AMBER], in: 1, vfx: [["dots", AMBER, 12, -6, 12, -5, 12, -4, 12, -3, 15, -6, 15, -5, 15, -4, 15, -3]], ms: 400 },
      { view: FRONT, lh: [3, 8, 1], at: [22, 0, 0, AMBER], head: [0, 1], vfx: [["dots", AMBER, 12, -6, 12, -5, 12, -4, 12, -3, 15, -6, 15, -5, 15, -4, 15, -3]], ms: 220 },
      { view: FRONT, lh: [3, 8, 1], at: [22, 0, 0, AMBER], ms: 400 },
      { view: FRONT, in: 1, ms: 700 },
    ]),
    // Out of turns until the plan resets: the drone sits on its charger at his feet, the battery filling
    // a bar at a time, while he waits, arms folded, a boot tapping.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, ...FOLD, at: [22, 28, 1, k % 2 ? GREEN : "#2a5a3a"], head: [1, 1],
      legs: k % 2 ? [TAP] : [], vfx: [...charger, ...battery(23, 24, 1 + Math.floor(k / 2))], blink: k === 5 ? 1 : 0, ms: 320 })) },
    // The checks passed: turned to you, both fists up, and the drone flies a loop overhead with its light
    // running green, sparks falling off it.
    celebrate: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [3, 3], rh: [20, 3], at: [22, -6, 0, GREEN], in: 1, vfx: [check(12, -6)], ms: 200 },
      { view: FRONT, lh: [3, 2], rh: [20, 2], at: [14, -9, 1, CY], vfx: [check(12, -6, "#b8ffd8"), ["dots", SPARK, 16, -2, 20, -4, 12, -3]], ms: 200 },
      { view: FRONT, lh: [3, 3], rh: [20, 3], at: [4, -6, 0, GREEN], vfx: [["dots", GREEN, 3, 2, 24, 4, 7, -1, 19, 0]], fx: [["note", 25, -8, GREEN]], ms: 220 },
      { view: FRONT, lh: [3, 2], rh: [20, 2], at: [14, -3, 1, MAG], vfx: [["dots", SPARK, 2, 10, 26, 8]], ms: 220 },
      { view: FRONT, in: 1, ...VISOR(CY2), ms: 400 },
    ]),
    // The checks failed: sirens. He hides the drone behind his back, looks the other way and whistles,
    // as the lights sweep red and blue across him.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, ...(k ? { at: [-4, 12, k, "#2a2a2a"] } : { at: [21, 0, 0, RED] }),
      head: k ? [-1, 0] : [1, 0], ...VISOR(k % 2 ? COP : RED), vfx: siren(k % 2),
      lamp: { x: k % 2 ? 0 : 28, y: 4, r: 10, c: k % 2 ? COP : RED }, fx: k === 0 ? [["bang", 12, -8, RED]] : k % 2 ? [["note", 6, -4, WHITE]] : [], ms: 200 })) },
    // An answer about to run out of time: turned to you, the drone hangs a stopwatch on its line in front
    // of him, its light blinking fast, and he taps a boot.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: FRONT, rh: [20, 9], at: [20, -6, k, k % 2 ? RED : AMBER],
      legs: k % 2 ? [TAP] : [], vfx: [["trail", 24, -1, 24, 2, "#9aa4b0"], ...watch(22, 3, k % 2), bang(31, -8, k % 2 ? RED : AMBER)], ms: 200 })) },
    // His air team at work beside him: Lug, then Zip, then Coo.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = TK.bird("burrovianus");
  HEADS[NAME] = { rows: [
    "..hhhh...", ".hhhhhh..", "hhhVVVV..", "hhyVVVnbb", ".hyyyobbB", "...jHj...",
  ], pal: { h: "#e6e6ec", V: "#2a90b0", y: "#f0c450", o: "#f0902e", n: "#d0601e", b: "#cdb58e", B: "#8a7050", j: "#3e6468", H: "#3e6468" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
// The Drone Pilot's wings. Under the flight suit he is still the lesser yellow-headed vulture, a calm
// glider: his wings stay folded at his sides through most of the day, while the drone does the work. When
// they open they show the bird's two tones: black coverts on top, and under them the long silver-grey
// flight feathers that make the species shine when it tilts over the grass. Drawn under him (`under`),
// so the helmet, the beak and the controller stay in front. He opens them only when the bird would: a
// rouse to shake the feathers, both spread wide to the sun, mantled behind the laser in a threat, jerked
// open in a fright, stretched in the yawn, flicked out on the dance steps, up with his fists when the
// checks pass, and beating as the thrusters lift him off.
{
  const NAME = "Drone Pilot";
  // The folded wings' own black (ramp black), and the silver-grey of the flight feathers.
  const WINGC = { W: "#1e1d24", Y: "#2b2a33", v: "#3b3a46", y: "#55545f", s: "#6e7380", S: "#9aa0ac" };
  // A wing as rows: the leading edge rises from the root (w-1, root) to the wrist (0, 0); black scalloped
  // coverts along it, then the silver flight feathers in rows of quills; the primaries hang under the
  // outer wing and end in separate dark fingers.
  const wingRows = (w, h, root) => Array.from({ length: h }, (_, y) => {
    const r = y <= root ? Math.round((y / root) * (w - 1)) : Math.max(1, w - 1 - Math.round(((y - root) * (w - 1)) / (h - root)));
    return Array.from({ length: w }, (_, x) => {
      if (x > r) return ".";
      if (y >= h - 4 && x % 2) return ".";
      if (y >= h - 2 && x % 4 === 2) return ".";
      const d = r - x;
      if (y <= root && d === 0) return "y";
      if (y <= root + 2 && d >= 1 && d <= 3) return (x + y) % 2 ? "v" : "Y";
      if (y <= root + 4 && d >= 4) return (x + y) % 3 ? "W" : "Y";
      if (y >= h - 2) return "Y";
      if (y >= h - 5) return x % 2 ? "S" : "Y";
      return x % 2 ? "s" : "W";
    }).join("");
  });
  const flip = (rows) => rows.map((r) => [...r].reverse().join(""));
  // The shoulders the wings grow from: (5, 10) and (20, 10). 2 raised and spread, 1 half open (mantled),
  // 3 spread level. Narrow enough that the tips stay inside the frame.
  const SHAPE = { 2: [9, 24, 10], 1: [7, 18, 6], 3: [9, 20, 5] };
  const wingL = (open) => { const [w, h, root] = SHAPE[open]; return pix(5 - (w - 1), 10 - root, wingRows(w, h, root), WINGC); };
  const wingR = (open) => { const [w, h, root] = SHAPE[open]; return pix(20, 10 - root, flip(wingRows(w, h, root)), WINGC); };
  const WF = (open) => [...wingL(open), ...wingR(open)];
  // The folded wings leave the drawing while the open ones show (the near one, the far one, or both).
  const FL = { chars: "WwM", rows: [10, 30], cols: [0, 4], dy: 40 }, FR = { chars: "WwM", rows: [10, 30], cols: [17, 24], dy: 40 };
  // A shrug: the folded wings lift a pixel.
  const SHRUG = [{ chars: "WwM", rows: [10, 30], cols: [0, 4], dy: -1 }, { chars: "WwM", rows: [10, 30], cols: [17, 24], dy: -1 }];
  const open = (f, under, hide = [FL, FR]) => ({ ...f, moves: [...(f.moves ?? []), ...hide], under: [...(f.under ?? []), ...under] });
  // With the controller out (the main view) his far wing stays folded behind it, and only the near one opens.
  const openW = (f, shape) => (f.side ? open(f, WF(shape)) : open(f, wingL(shape), [FL]));
  // Down shaken loose, and the dust off the ground.
  const down = (s) => ["dots", "#c8ccd4", ...[[1, 14], [27, 9], [0, 20], [28, 17], [3, 6]].map(([x, y], k) => [x + ((s + k) % 3) - 1, y + s]).flat()];
  const dust = (s) => ["dots", "#8a8494", 1 + s, 30 - s, 27 - s, 31 - s, 3, 26 + s, 25, 25 + s];

  // Idle: after the drone's scan he rouses, as the bird does: a shrug, the wings shaken half open, a
  // feather drifting off, and they fold again.
  const I = IDLE[NAME];
  IDLE[NAME] = [...I.slice(0, -2),
    { moves: SHRUG, ms: 180 },
    openW({ vfx: [dust(0)], ms: 140 }, 1), openW({ vfx: [down(0)], ms: 140 }, 3),
    openW({ vfx: [down(2)], ms: 120 }, 1),
    { moves: SHRUG, vfx: [down(4)], ms: 160 }, { vfx: [["dots", "#c8ccd4", 1, 27]], ms: 300 },
    ...I.slice(-2)];

  const U = UNIQUE[NAME];
  Object.assign(U, {
    // Basking: arms folded, both wings spread wide and held up to the sun, as a vulture warms itself.
    sun: { ...U.sun, frames: U.sun.frames.map((f, k) => openW(f, k % 2 ? 3 : 2)) },
    // Threatening: the wings mantled half open behind the red laser.
    threat: { ...U.threat, frames: U.threat.frames.map((f, k) => openW(f, k === 1 ? 3 : 1)) },
    // Startled: the wings jerk open with the jump and fall shut as the drone drifts back.
    startle: { ...U.startle, frames: U.startle.frames.map((f, i) => (i === 0 ? openW(f, 3) : i === 1 ? openW(f, 1) : f)) },
    // The yawn is a bird's stretch too: both wings up with the arms, then folded with them.
    yawn: { ...U.yawn, frames: U.yawn.frames.map((f, i) => (i === 2 ? openW(f, 2) : i === 3 ? openW(f, 3) : i === 4 ? openW(f, 1) : f)) },
    // Preening: the visor wiped clean, he rouses and shakes his feathers into place.
    preen: { ...U.preen, frames: [...U.preen.frames.slice(0, -1),
      openW({ side: "bare", vfx: [down(0)], ms: 140 }, 1), openW({ side: "bare", vfx: [down(2)], ms: 140 }, 3),
      { side: "bare", moves: SHRUG, vfx: [down(4)], ms: 200 }, ...U.preen.frames.slice(-1)] },
    // Dancing: a wing flicks out on each step, left, then right.
    dance: { ...U.dance, frames: U.dance.frames.map((f, k) => (k === 0 ? open(f, wingL(1), [FL]) : k === 2 ? open(f, wingR(1), [FR]) : f)) },
    // The checks passed: the wings go up wide with his fists while the drone loops overhead.
    celebrate: { ...U.celebrate, frames: U.celebrate.frames.map((f, i) => (i >= 2 && i <= 5 ? openW(f, i % 2 ? 2 : 3) : i === 6 ? openW(f, 1) : f)) },
  });

  // Taking off: the wings beat as the thrusters lift him, until he turns into the bird.
  const fly = U.fly;
  let beat = 0;
  const firstChange = fly.frames.findIndex((f) => f.dissolve);
  U.fly = { ...fly, frames: fly.frames.map((f, i) => (i < firstChange && i > 0 ? openW(f, [1, 3, 2, 3][beat++ % 4]) : f)) };
}
