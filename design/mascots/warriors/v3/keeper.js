// Era III. The Stonegate Keeper's own clips, every one of them here. Who he is, in every clip: a
// slender-billed vulture who has kept the crypt's door so long the stone has crept up him. Slow,
// silent, dry, patient past patience: he says little and moves less, and when he stands still too
// long the stone takes a little more of him (he sleeps as a statue, and plays one when he must).
// The door is his tower shield and the keyhole in it is the crypt's eye: ghost-fire shows through
// it, it beats when he waits on you, it looks for him and swallows what you give him. His hammer is
// a headstone on a haft, and he reads the name on it. Moss grows on him; flowers open on it under
// the moon. At rest the hammer stands in his far hand; when that hand has other work it goes
// ("bare", crypt.js), and the clips that speak to you turn him to you ("front"). His crew is the
// crypt's quiet ones: a little gargoyle that wakes on its plinth, a snail whose shell burns with
// ghost-fire, and a raven on a headstone.
{
  const NAME = "Stonegate Keeper";
  const GF = "#6af0c8", GF2 = "#d2fff2", GFD = "#24a088", GFX = "#145a50";
  const STK = "#1c1a22", STD = "#3e3c48", STM = "#5a5866", STL = "#7a7886", STH = "#a2a0ae";
  const MOSD = "#243c2a", MOS = "#3e6040", MOSL = "#6a9050", CAP = "#d8c8a0", PETAL = "#e8f0f4";
  const INK = "#0c0a10", AMBER = "#ffb347", EMBER = "#6b4a2a", BLOOD = "#e8463c", WATER = "#8ab4ff";
  const COP = "#3a6aff", SIREN = "#ff4a5a", GREEN = "#7ad86a", IRON = "#a8a8b6";
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    if (a.recolor || p.recolor) o.recolor = { ...a.recolor, ...p.recolor };
    return o;
  }, {});

  // The headstone hammer leaves the drawing and is drawn at a hand. The hand at rest covers the
  // haft: `fill` puts back the wood it hides.
  WEAPONS[NAME] = { name: "headstone hammer", chars: "NPZptvwWQRdz", pivot: [5.5, 18], angle: -90, fill: [5, 13, 18, "d"] };
  // His far arm: a grave-green sleeve, 3 px, and a leather hand. It drops the arm it replaces
  // (hanging in "bare", at your left in "front").
  const ARM = "ulmCF";
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const DROP = { chars: ARM, rows: [13, 21], cols: [4, 8], to: "A" }, DROPF = { chars: ARM, rows: [15, 23], cols: [1, 5], to: "A" };
  const SP = (hx, hy, ang) => ({ side: "bare", drop: DROP, draw: [["sleeve", 7, 13, hx, hy, "grave", null, 1], ["weapon", hx, hy, ang], ["fist", hx, hy, "leather"]] });
  const HAND = (hx, hy, up) => ({ side: "bare", drop: DROP, draw: [["sleeve", 7, 13, hx, hy, "grave", null, 1], ["glove", hx, hy, "leather", up]] });
  const SPF = (hx, hy, ang) => ({ side: "front", drop: DROPF, draw: [["sleeve", 4, 14, hx, hy, "grave", null, 1], ["weapon", hx, hy, ang], ["fist", hx, hy, "leather"]] });
  const HANDF = (hx, hy, up) => ({ side: "front", drop: DROPF, draw: [["sleeve", 4, 14, hx, hy, "grave", null, 1], ["glove", hx, hy, "leather", up]] });
  const STANDF = [3, 20];
  // The hammer stood in the ground behind him while his hand is busy.
  const PLANT = { draw: [["weapon", 1, 18, -90]] };

  // The keyhole in his door: lit, out, amber, red. The cracks in his robe burn with it.
  const KEY = { recolor: { "@": GF2, $: GF } }, KEYW = { recolor: { "@": "#ffffff", $: GF2, e: GF } };
  const SHUT = { recolor: { "@": STK, $: STK } }, AMB = { recolor: { "@": AMBER, $: EMBER } };
  const RAGE = { recolor: { "@": "#ff6a4a", $: "#a82a1a", f: "#ff5a3a", U: "#ffd0b0", e: "#a82a1a" } };
  // Stone taking him: his robe and sleeve (1), then his face too (2): a statue.
  const ROBE = { c: STK, a: STD, A: STM, V: STL, O: STH, u: STD, l: STM, m: STL, C: STD, F: STM };
  const FACE = { h: STD, j: STM, J: STL, K: STH, D: STD, E: STL, B: STH, b: STM, f: STD, U: STM, n: STK };
  const STONE1 = { recolor: ROBE }, STATUE = { recolor: { ...ROBE, ...FACE, e: STD } };
  // Where things are: the keyhole (side, front), his eyes.
  const HOLE = [22, 18], HOLEF = [21, 20];

  // Props.
  const prop = (x, y, rows) => pix(x, y, rows, { k: STK, s: STD, S: STM, T: STL, X: STH, g: MOSD, G: MOS, H: MOSL, q: CAP, e: GF, E: GFD, w: PETAL, n: INK, i: IRON, r: "#5a4430" });
  // A small headstone, its name cut in `n` lines so far.
  const stone = (x, y, n = 0) => prop(x, y, [".kkkk.", "kSXTSk", n > 0 ? "kSkkSk" : "kSTTSk", n > 1 ? "kTkTSk" : "kSTTSk", n > 2 ? "kSkkSk" : "kSTTSk", "kSTTSk", "kgGHgk"]);
  const marker = (x, y, lit) => prop(x, y, [".kk.", "kXTk", lit ? "kEek" : "kSSk", "kTSk", "gGHg"]);
  const moon = (k) => prop(12, -7, k ? [".TXX.", "TXXXT", "XXXXX", "TXXXT", ".TXT."] : [".TXT.", "TXXXT", "XXXXX", "TXXXT", ".TXX."]);
  // Pale flowers opening in the moss on his shoulders (side, front).
  const flowers = (pts) => ["dots", PETAL, ...pts.flat()];
  // The ring of keys in his hand.
  const keys = (x, y, k) => prop(x, y, k % 2 ? [".ii.", "i..i", ".ii.", ".i.i", "i..i", "i.i."] : [".ii.", "i..i", ".ii.", "i.i.", ".i.i", ".i.i"]);
  // His wings, grey under the moss, stone falling off them as they open.
  const WINGC = { c: "#3e3c48", a: "#6a6872", W: "#9a98a4", s: STL, g: MOS };
  const WINGS = [
    ["...ccc.....", "..caaac....", ".caWWaac...", "caWaaWaac..", "caaaaaaWc..", "caWaWaWac..", "cWaWaWaWc..", "cWaWaWaWc..",
      "cWaWaWac...", ".cWcWcWc...", ".c.c.c.c..."],
    ["..ccccc.....", ".caaWWaacc..", "caWaaaaaWacc", "cWaWaWaWaWac", ".cWaWaWaWac.", "..cWcWcWcc..", "..c.c.c.c..."],
  ];
  const wing = (k = 0, dy = 0) => pix(-3, (k ? 8 : -2) + dy, WINGS[k], WINGC);

  // Attack: the headstone comes down. He heaves the hammer up over his head and brings it down on the
  // ground before him; the earth cracks, ghost-fire runs along the crack and spurts up out of it.
  const spurt = (x, h, c = GF) => ["dots", c, ...Array.from({ length: h }, (_, i) => [x + (i % 2), 34 - i]).flat()];
  ACTIONS[NAME] = [
    P(SP(5, 18, -90), { ms: 220 }),
    P(SP(7, 11, -125), { lean: -1, ms: 240 }),
    P(SP(9, 8, -125), KEY, { lean: -1, dy: -1, ms: 160 }),
    P(SP(16, 9, -15), KEY, { lean: 1, vfx: [["arc", 9, 12, 16, -100, -15, STL, 2]], ms: 70 }),
    P(SP(19, 16, 45), KEYW, { lean: 1, dx: 1, vfx: [["arc", 9, 12, 18, -40, 45, STM, 2], ["burst", 32, 33, 4, STL], ["puff", 29, 34, 2]], glow: 1, ms: 130 }),
    P(SP(19, 16, 45), KEYW, { lean: 1, dx: 1, vfx: [["trail", 33, 35, 46, 35, GF], spurt(38, 3), spurt(43, 2, GFD), ["dots", STL, 30, 30, 35, 29, 37, 31]], glow: 1, ms: 120 }),
    P(SP(19, 16, 45), KEY, { lean: 1, vfx: [["trail", 34, 35, 58, 35, GFD], spurt(42, 5, GFD), spurt(48, 6), spurt(54, 4, GF2), ["dots", STM, 31, 33, 39, 33]], ms: 140 }),
    P(SP(14, 13, -30), { vfx: [["dots", GFX, 44, 32, 50, 31, 56, 33], ["dots", STD, 36, 35, 46, 35]], ms: 200 }),
    P(SP(5, 18, -90), { ms: 380 }),
  ];

  // Running a command: a heavy stone stride, the hammer sloped back over his shoulder, the door before him.
  RUN[NAME] = { back: { rows: [31, 35], cols: [5, 10] }, front: { rows: [31, 35], cols: [11, 17] }, top: 31, dust: [7, 15], extra: SP(7, 12, -115) };

  // Done: the door holds. He brings the hammer's foot down by the door; the keyhole flares, ghost-fire
  // runs up the cracks of his robe, and the moss on him flowers.
  DONE[NAME] = [
    P(SP(5, 18, -90), { ms: 200 }),
    P(SP(5, 12, -90), { dy: -1, ms: 180 }),
    P(SP(5, 18, -90), KEYW, { vfx: [["ring", 7, 35, 5, 1, STL, false], ["puff", 4, 34, 1]], glow: 1, ms: 120 }),
    P(SP(5, 18, -90), KEYW, { vfx: [["ring", 7, 35, 10, 2, STM, true], ["dots", GF, 8, 30, 10, 28, 12, 26]], glow: 1, ms: 200 }),
    P(SP(5, 18, -90), KEY, { head: [0, -1], vfx: [flowers([[6, 12], [10, 11], [14, 13]]), ["dots", GF, 8, 24, 11, 22]], ms: 260 }),
    P(SP(5, 18, -90), KEY, { head: [0, -1], vfx: [flowers([[6, 12], [10, 11], [14, 13], [4, 14], [12, 15]]), ["dots", CAP, 7, 11, 13, 12]], fx: [["star", 15, -6, PETAL]], ms: 320 }),
    P(SP(5, 18, -90), { vfx: [flowers([[6, 12], [10, 11], [14, 13], [4, 14], [12, 15]])], ms: 600 }),
  ];

  // Sleep: he sleeps as a statue: the stone takes him whole, face and all; a moth comes to rest on
  // his head and goes again.
  SLEEP[NAME] = [0, 1, 2, 3].map((k) => P(STATUE, SHUT, { head: [0, 1], band: k % 2, blink: 1, fx: k % 2 ? ZZ(12, -2) : Z(12, -2),
    vfx: k === 1 || k === 2 ? [["dots", PETAL, 13, -1, 15, -1], ["dots", STL, 14, 0]] : [], ms: 1300 }));

  // Approval: turned to you, the hammer grounded, he waits on your word; the keyhole beats amber.
  APPROVAL[NAME] = [
    P(SPF(...STANDF, -90), { ms: 140 }),
    P(SPF(3, 19, -90), AMB, { dy: -1, fx: [["bang", 13, -7, AMBER]], glow: 1, ms: 300 }),
    P(SPF(...STANDF, -90), { vfx: [["puff", 3, 35, 1]], fx: [["bang", 13, -7, AMBER]], ms: 260 }),
    P(SPF(...STANDF, -90), AMB, { fx: [["bang", 13, -7, AMBER]], glow: 1, ms: 300 }),
    P(SPF(...STANDF, -90), { blink: 1, fx: [["bang", 13, -7, AMBER]], ms: 260 }),
  ];

  // Search: he turns the door out and the crypt looks for him: a beam of ghost-fire out of the
  // keyhole, low, then high, until something shines back.
  const BEAM = (x, y) => [["trail", HOLE[0] + 1, HOLE[1], x, y, GFD], ["trail", HOLE[0] + 1, HOLE[1] + 1, x, y + 2, GFD], ["dots", GF, x, y, x, y + 1, x + 1, y + 1]];
  SEARCH[NAME] = [
    P(KEY, { gear: [1, 0], head: [1, 1], vfx: BEAM(35, 31), ms: 340 }),
    P(KEY, { gear: [1, 0], head: [1, 0], vfx: BEAM(36, 20), ms: 340 }),
    P(KEY, { gear: [1, -1], head: [1, -1], vfx: BEAM(35, 6), ms: 340 }),
    P(KEY, { gear: [1, 0], head: [1, 0], blink: 1, vfx: BEAM(36, 15), ms: 200 }),
    P(KEYW, { gear: [1, 0], head: [1, 1], vfx: [...BEAM(34, 32), ["burst", 34, 32, 2, GF2]], fx: [["bang", 13, -7, GF]], glow: 1, ms: 460 }),
  ];

  // Fail: he brings the hammer down and the headstone splits off its haft; the stone takes his robe
  // and his sleeve while he looks at it, and he sinks down behind his door.
  const SPLIT = prop(0, 31, [".kkk.kk", "kSXTkTk", "kSTkTSk", "kgGHgGk"]);
  const HAFT = { draw: [["sleeve", 7, 13, 8, 20, "grave", null, 1], ["fist", 8, 20, "leather"]], vfx: [["trail", 3, 21, 14, 21, "#3a2a1c"], ["trail", 4, 22, 13, 22, "#5a4430"]] };
  FAIL[NAME] = [
    P(SP(9, 8, -125), { ms: 200 }),
    P(SP(16, 12, 0), KEYW, { vfx: [["burst", 27, 12, 2, STL]], fx: [["bang", 13, -7]], ms: 120 }),
    P(BARE, { drop: DROP }, HAFT, { vfx: [...SPLIT, ["dots", STL, 24, 9, 26, 12]], ms: 200 }),
    ...SHAKE(P(BARE, { drop: DROP }, HAFT, SHUT, { vfx: SPLIT, recolor: { f: BLOOD, U: "#ffb0a0" } }), 4, 70),
    ...DOWN(10, -1, P(BARE, { drop: DROP }, HAFT, STONE1, SHUT, { sink: { by: 4, above: 33 }, head: [-1, 1], vfx: SPLIT })),
  ];

  // Hello: turned to you, he holds up the crypt's keys and jingles them; the keyhole lights to see you.
  HELLO[NAME] = [
    P(FRONT, { ms: 200 }),
    P(HANDF(6, 10), KEY, { vfx: keys(5, 11, 0), ms: 200 }),
    P(HANDF(7, 9), KEY, { vfx: [...keys(6, 10, 1), ["dots", IRON, 4, 9, 11, 10]], fx: [["talk", 25, -4, STL]], ms: 180 }),
    P(HANDF(6, 10), KEY, { vfx: keys(5, 11, 0), ms: 180 }),
    P(HANDF(7, 9), KEY, { blink: 1, vfx: [...keys(6, 10, 1), ["dots", IRON, 4, 9, 11, 10]], fx: [["talk", 25, -4, GF]], ms: 200 }),
    P(FRONT, { ms: 400 }),
  ];

  // His crew, the crypt's quiet ones, on the right of him: the gargoyle wakes on its plinth and
  // stretches; two adds the snail, its shell burning, on a headstone; three adds the raven on another.
  const garg = (x, y, k) => prop(x, y, [
    k % 2 ? "k....k.." : ".k..k...", k % 2 ? "kSkkSk.." : ".kSSk...", ".kXSSk..", ".keSek.k", "kSTTTSkS", "kSkTTkSk", ".kSSSSk.", ".k.kk.k.", "kSk..kSk",
  ]);
  const plinth = () => prop(31, 29, ["kkkkkkkkk", "kTXXTTTSk", "kSSTTSSsk", "kgGHgGgGk", "kkkkkkkkk"]);
  const SNAIL = { k: STK, s: "#6a5a48", S: "#8a7a62", e: GF, E: GFD, w: GF2 };
  const snail = (x) => pix(x, 23, ["..kkk..", ".kEeEk.", "kEewEEk", "kEeeEk.", "SSSSSSs", ".s....s"], SNAIL);
  const RAVEN = { k: "#141218", K: "#2a2632", e: GF, B: "#3a3640" };
  const raven = (k) => pix(52, 13, k % 4 === 2 ? ["..kk...", ".kKek..", "kkKkkBB", ".kKKk..", "kKKKKk.", "kkKKk..", "..k.k.."] : ["..kk...", ".kKek..", ".kKkBB.", ".kKKk..", "kKKKKk.", ".kKKk..", "..k.k.."], RAVEN);
  const crypt = (n, f) => {
    const out = [...plinth(), ...garg(32, 20, f)];
    if (n >= 2) out.push(...stone(42, 28), ...snail(41 + (f % 4 > 1 ? 1 : 0)));
    if (n === 3) out.push(...stone(51, 20, 2), ...raven(f));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => P(f % 4 === 1 ? KEY : {}, {
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0, vfx: crypt(n, f), fx: n === 3 && f === 6 ? [["note", 54, 9, STL]] : [], ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: the haft against his beak, still as the stone; the keyhole does his thinking, and the
    // thought rises out of it, dot by dot.
    think: { loop: true, frames: [
      P(SP(10, 12, -90), { head: [1, 1], ms: 460 }),
      P(SP(10, 12, -90), KEY, { head: [1, 1], ms: 360 }),
      P(SP(10, 12, -90), KEY, { head: [1, 1], vfx: [["dots", GFD, 23, 14]], fx: [["dot", 18, -2, GF]], ms: 360 }),
      P(SP(10, 12, -90), KEY, { head: [1, 1], vfx: [["dots", GFD, 24, 10]], fx: [["dot", 18, -2, GF], ["dot", 20, -4, GF]], ms: 360 }),
      P(SP(10, 12, -90), KEYW, { head: [1, 1], fx: [["dot", 18, -2, GF], ["dot", 20, -4, GF], ["dot", 22, -6, GF2]], glow: 1, ms: 560 }),
      P(SP(10, 12, -90), { head: [1, 1], blink: 1, ms: 140 }),
    ] },
    // Reading: the name on his own hammer. He holds the headstone up before his eye and reads it down,
    // the keyhole's light running along the letters.
    read: { loop: true, frames: [0, 1, 2, 3].map((k) => P(SP(25, 23, -80), KEY, {
      head: [1, k < 2 ? 0 : 1], blink: k === 3 ? 1 : 0, vfx: k < 3 ? [["dots", GF2, 24 + k, 8 + k * 2, 25 + k, 8 + k * 2]] : [], ms: k === 3 ? 160 : 520 })) },
    // Asking: he tilts his head one way, then the other, the keys jingling at his belt, over a "?".
    question: { loop: true, frames: [
      { head: [-1, 0], vfx: [["dots", IRON, 10, 28]], fx: [["ask", 13, -7, STL]], ms: 420 },
      { head: [-1, 0], blink: 1, fx: [["ask", 13, -8, GF]], ms: 140 },
      { head: [1, 1], vfx: [["dots", IRON, 13, 28]], fx: [["ask", 13, -7, STL]], ms: 420 },
      P(KEY, { head: [1, 1], fx: [["ask", 13, -8, GF]], ms: 300 }),
    ] },
    // Listening: he lays his head to the door, and listens to what is on the other side of it.
    listen: { loop: true, frames: [
      { head: [1, 2], gear: [-1, 0], ms: 300 },
      P(KEY, { head: [1, 2], gear: [-1, 0], vfx: [["arc", 27, 20, 3, -60, 60, GF, 1]], ms: 260 }),
      { head: [1, 2], gear: [-1, 0], vfx: [["arc", 27, 20, 3, -60, 60, GF, 1], ["arc", 27, 20, 6, -55, 55, GFD, 1]], ms: 260 },
      P(KEY, { head: [1, 2], gear: [-1, 0], vfx: [["arc", 27, 20, 6, -55, 55, GFD, 1]], ms: 260 }),
      { head: [1, 2], gear: [-1, 0], blink: 1, ms: 160 },
      { head: [1, 2], gear: [-1, 0], ms: 400 },
    ] },
    // Speaking: turned to you, few words, slow; the keyhole lights with each.
    speak: { loop: true, frames: [
      P(KEY, { fx: [["talk", 22, -3, STL]], ms: 200 }),
      { fx: [["talk", 22, -3, STL]], ms: 160 },
      P(KEYW, { fx: [["talk", 22, -3, GF]], glow: 1, ms: 200 }),
      { blink: 1, ms: 120 }, { ms: 400 },
    ].map((f) => P(SPF(...STANDF, -90), f)) },
    // Dancing: a slow stone shuffle, foot to foot, dust off his robe and the moss shaking loose.
    dance: { loop: true, frames: [
      P(SP(5, 16, -95), { dy: -1, lean: -1, vfx: [["dots", MOS, 4, 17, 15, 19]], fx: [["note", 9, -8, STL]], ms: 240 }),
      P(SP(5, 18, -90), { vfx: [["puff", 7, 35, 1], ["dots", STL, 3, 35, 9, 35]], ms: 160 }),
      P(SP(5, 16, -85), KEY, { dy: -1, lean: 1, vfx: [["dots", MOS, 3, 21, 16, 17]], fx: [["note", 24, -5, GF]], ms: 240 }),
      P(SP(5, 18, -90), { vfx: [["puff", 15, 35, 1], ["dots", STL, 13, 35, 18, 35]], ms: 160 }),
    ] },
    // Swallowing (a dropped file): he takes it to his door and puts it through the keyhole; the crypt
    // takes it, and the keyhole flares.
    swallow: { loop: false, frames: [
      P(PLANT, HAND(16, 9), { vfx: prop(15, 6, ["TXX", "XTT"]), ms: 260 }),
      P(PLANT, HAND(20, 15), { head: [1, 1], vfx: prop(20, 14, ["TX", "XT"]), ms: 240 }),
      P(PLANT, HAND(21, 17), { head: [1, 1], vfx: prop(22, 17, ["X"]), ms: 200 }),
      P(PLANT, HAND(20, 16), KEYW, { head: [1, 1], vfx: [["dots", GF2, 21, 15, 24, 17, 22, 21]], glow: 1, ms: 300 }),
      P(KEY, { blink: 1, ms: 260 }),
      { blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Preening: he brushes the moss on his shoulder; bits of it fall, and a little mushroom comes up.
    preen: { loop: false, frames: [
      P(PLANT, HAND(10, 11), { head: [-1, 1], ms: 220 }),
      P(PLANT, HAND(12, 12), { head: [-1, 1], vfx: [["dots", MOS, 14, 16, 16, 18]], ms: 180 }),
      P(PLANT, HAND(10, 11), { head: [-1, 1], vfx: [["dots", MOS, 15, 22, 17, 25]], ms: 180 }),
      P(PLANT, HAND(12, 12), { head: [-1, 1], vfx: [["dots", MOSD, 16, 30, 17, 33]], ms: 180 }),
      { head: [0, 1], vfx: [["dots", CAP, 9, 10, 10, 10], ["dots", "#a8987a", 9, 11]], ms: 300 },
      { blink: 1, vfx: [["dots", CAP, 9, 10, 10, 10], ["dots", "#a8987a", 9, 11]], ms: 200 }, { vfx: [["dots", CAP, 9, 10, 10, 10]], ms: 400 },
    ] },
    // Startled: a crack runs up his robe with a snap, the keyhole flares; he jumps, and chips of stone
    // and moss fly off him.
    startle: { loop: false, frames: [
      P(KEYW, { vfx: [["dots", GF2, 8, 30, 9, 28, 10, 26]], glow: 1, ms: 120 }),
      P(KEYW, { dy: -2, gear: [0, -1], vfx: [["dots", STL, 2, 26, 17, 25, 1, 30], ["dots", MOS, 3, 14, 16, 12]], fx: [["bang", 13, -8]], glow: 1, ms: 140 }),
      P(KEY, { dy: -1, gear: [0, -1], vfx: [["dots", STM, 0, 33, 19, 32], ["dots", MOS, 2, 20, 17, 19]], fx: [["bang", 13, -7]], ms: 200 }),
      { head: [1, 0], ms: 240 },
      { head: [-1, 0], ms: 240 },
      { blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Basking: the moon, not the sun. Turned to you, he lifts his face to it, eyes shut, and the moss
    // on his shoulders flowers in its light.
    sun: { loop: true, frames: [0, 1].map((k) => P(SPF(...STANDF, -90), { head: [0, -1], blink: 1, band: k,
      vfx: [...moon(k), flowers(k ? [[5, 12], [9, 11], [20, 11], [24, 12], [7, 14], [22, 14]] : [[5, 12], [9, 11], [20, 11], [24, 12]])],
      lamp: { x: 14, y: -5, r: 24, c: "#c8e0f0" }, ms: 900 })) },
    // Threatening: the door forward, the hammer up behind it; the keyhole and his eyes burn red.
    threat: { loop: true, frames: [
      P(SP(8, 10, -135), RAGE, { head: [1, 1], gear: [1, 0], lean: 1, ms: 500 }),
      P(SP(8, 9, -135), RAGE, { head: [1, 1], gear: [1, 0], lean: 1, vfx: [["puff", 28, 6, 1]], fx: [["vein", 21, -5]], glow: 1, ms: 160 }),
      P(SP(8, 9, -135), RAGE, { head: [1, 1], gear: [1, 0], lean: 1, dx: 1, ms: 90 }),
      P(SP(8, 10, -135), RAGE, { head: [1, 1], gear: [1, 0], lean: 1, ms: 400 }),
    ] },
    // Gaping: a long, slow gape, head back, a little dust out of the stone collar.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 320 },
      { head: [0, -2], blink: 1, vfx: [["dots", INK, 22, 5, 23, 5, 24, 5]], ms: 320 },
      { head: [0, -2], blink: 1, vfx: [["dots", INK, 22, 5, 23, 5, 24, 5], ["puff", 14, 10, 1]], ms: 320 },
      { head: [0, -1], blink: 1, ms: 240 },
      { ms: 160 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Flying (his take-off; the change into the bird is shared): the stone cracks off his back, two
    // grey wings open out of the moss, two heavy beats, and he lifts off in a fall of chips.
    fly: { loop: true, frames: [
      P(SP(5, 18, -90), { vfx: [["dots", STL, 2, 14, 3, 18], ...wing(1)], ms: 240 }),
      P(SP(5, 18, -90), KEY, { vfx: [...wing(0), ["dots", STM, 1, 24, 2, 29]], ms: 160 }),
      P(SP(5, 18, -90), { dy: -2, vfx: [...wing(1, -2), ["ring", 13, 35, 8, 1, STL, true], ["puff", 4, 34, 1], ["puff", 22, 34, 1], ["dots", STM, 3, 33, 18, 34]], ms: 160 }),
      P(SP(5, 18, -90), KEY, { dy: -4, vfx: [...wing(0, -4), ["ring", 13, 35, 11, 2, STM, true]], ms: 200 }),
      P(SP(5, 18, -90), { dy: -6, vfx: [...wing(1, -6)], ms: 220 }),
      P(SP(5, 18, -90), { dy: -5, vfx: [...wing(0, -5)], ms: 220 }),
      P(SP(5, 18, -90), { dy: -2, vfx: [...wing(1, -2)], ms: 200 }),
      { band: 1, vfx: [["puff", 6, 35, 1], ["puff", 20, 35, 1]], ms: 200 }, { ms: 500 },
    ] },
    // Editing: he cuts a name into a headstone, a chisel against it and the hammer's foot on the
    // chisel, the name growing line by line.
    edit: { loop: true, cw: AW, frames: [[0, 0], [1, 1], [1, 0], [2, 1], [2, 0], [3, 1]].map(([n, k], i) => P(SP(k ? 21 : 19, k ? 19 : 16, k ? 5 : -10), {
      head: [1, 1], blink: i === 5 ? 1 : 0, vfx: [...stone(37, 28, n), ...prop(35, 28 + Math.min(n, 2) + 1, ["kiii"]), ...(k ? [["dots", STL, 36, 26, 34, 25]] : [])], ms: k ? 140 : 220 })) },
    // Planning: he sets out grave markers in a row, tapping each into the ground with the hammer's
    // foot; when the row is set their stones light.
    plan: { loop: true, cw: AW, frames: [0, 1, 2, 3].map((n) => P(SP(n === 3 ? 18 : 15 + n * 2, n === 3 ? 16 : 20, n === 3 ? 20 : 80), n === 3 ? KEY : {}, {
      head: [1, n % 2 ? 2 : 1], vfx: [...[31, 36, 41].slice(0, n).flatMap((x) => marker(x, 30, n === 3)), ...(n < 3 ? [["puff", 31 + n * 5, 35, 1]] : [])],
      glow: n === 3 ? 1 : 0, ms: n === 3 ? 600 : 360 })) },
    // A helper sent: he knocks on his door, and the little gargoyle on its plinth wakes, shakes off the
    // dust and stretches. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      P({ gear: [-1, 0] }, { vfx: [...plinth(), ...prop(32, 20, [".k..k...", ".kSSk...", ".kXSSk..", ".kSSSk.k", "kSTTTSkS", "kSkTTkSk", ".kSSSSk.", ".k.kk.k.", "kSk..kSk"])], ms: 200 }),
      P(KEY, { vfx: [...plinth(), ...garg(32, 20, 0)], fx: [["note", 22, -4, STL]], ms: 260 }),
      { head: [1, 0], vfx: [...plinth(), ...garg(32, 20, 1), ["puff", 35, 19, 1]], ms: 200 },
      { head: [1, 0], vfx: [...plinth(), ...garg(32, 19, 0)], ms: 160 },
      { head: [1, 0], vfx: [...plinth(), ...garg(32, 20, 1)], ms: 240 },
      { head: [1, 1], vfx: [...plinth(), ...garg(32, 20, 0)], ms: 400 },
    ] },
    // The web: a moth of ghost-fire goes out through the keyhole into the dark, and comes back with word.
    web: { loop: true, frames: [
      P(KEY, { head: [1, 0], ms: 220 }),
      P(KEYW, { head: [1, 0], vfx: [["dots", GF2, 24, 17, 25, 16, 25, 18]], glow: 1, ms: 160 }),
      { head: [1, -1], vfx: [["dots", GF, 30, 12, 31, 11, 31, 13]], ms: 180 },
      { head: [1, -1], vfx: [["dots", GFD, 35, 6, 36, 5, 36, 7]], ms: 260 },
      { head: [1, 0], vfx: [["dots", GF, 31, 13, 32, 12, 32, 14]], ms: 200 },
      P(KEYW, { head: [1, 0], vfx: [["dots", GF2, 25, 17]], fx: [["star", 30, -4, GF2]], glow: 1, ms: 360 }),
      { blink: 1, ms: 200 },
    ] },

    // Context nearly full: the stone takes him. Turned to you, he strains against it as it climbs his
    // robe, his sleeve, his face, until he is a statue but for the eyes.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => P(SPF(...STANDF, -90),
      n === 0 ? {} : n === 1 ? { recolor: { c: STK, a: STD, A: STM, V: STL, O: STH } } : n === 2 ? STONE1 : { recolor: { ...ROBE, ...FACE, f: GF, U: GF2 } },
      { vfx: n > 0 ? [["dots", WATER, 23, 6]] : [], ...(n > 1 ? { sink: { by: n - 1, above: 33 }, band: 1 } : {}), dx: n === 3 ? 1 : 0, ms: n === 3 ? 520 : 380 })) },
    // A tool failed and the job goes on: he catches his stone foot on a root, lurches, steadies on the
    // hammer, glares at the root, and stands still again.
    stumble: { loop: false, frames: [
      { vfx: prop(15, 33, ["rr.r", ".rr."]), legs: [{ rows: [31, 35], cols: [11, 17], dx: 1 }], ms: 140 },
      P(SP(4, 19, -100), { lean: 2, head: [2, 1], fx: [["bang", 13, -7]], vfx: [...prop(15, 33, ["rr.r", ".rr."]), ["puff", 17, 33, 1], ["dots", STL, 18, 30, 20, 31]], ms: 120 }),
      P(SP(4, 19, -95), { lean: 1, head: [1, 1], vfx: prop(15, 33, ["rr.r", ".rr."]), ms: 220 }),
      P(SP(5, 18, -90), RAGE, { head: [1, 2], vfx: prop(15, 33, ["rr.r", ".rr."]), ms: 300 }),
      { blink: 1, vfx: prop(15, 33, ["rr.r", ".rr."]), ms: 140 }, { vfx: prop(15, 33, ["rr.r", ".rr."]), ms: 400 },
    ] },
    // Before he sleeps: a long stretch, the hammer across over his head, moss falling; then the stone
    // starts up his robe.
    yawn: { loop: false, frames: [
      { ms: 160 },
      P(SP(12, -1, 0), { head: [0, -1], lean: -1, blink: 1, vfx: [["dots", MOS, 3, 16, 15, 18]], ms: 600 }),
      P(SP(12, -2, 0), { head: [0, -1], lean: -1, blink: 1, vfx: [["puff", 25, 6, 1], ["dots", MOS, 2, 24, 16, 26]], ms: 300 }),
      { blink: 1, head: [0, 1], ms: 300 },
      P(STONE1, { head: [0, 1], band: 1, blink: 1, ms: 900 }),
    ] },
    // The user stopped him: turned to you, he sets the door down before him with a boom and the
    // keyhole goes dark; nothing passes.
    stopped: { loop: false, frames: [
      P(SPF(...STANDF, -90), { ms: 160 }),
      P(SPF(...STANDF, -90), KEYW, { gear: [0, -1], glow: 1, ms: 200 }),
      P(SPF(...STANDF, -90), SHUT, { gear: [0, 1], vfx: [["puff", 17, 35, 1], ["puff", 27, 35, 1]], fx: [["bang", 13, -7]], ms: 400 }),
      P(SPF(...STANDF, -90), SHUT, { gear: [0, 1], head: [0, 1], ms: 600 }),
      P(SPF(...STANDF, -90), { ms: 700 }),
    ] },
    // Out of turns until the plan resets: he waits as only stone can. Moss grows over the hammer's
    // head, a mushroom comes up at his foot, the keyhole dims.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(k > 3 ? { recolor: { "@": GFD, $: GFX } } : {}, {
      head: [0, k < 3 ? 0 : 1], blink: k === 5 ? 1 : 0,
      vfx: [["dots", MOSL, ...[[2, 1], [3, 1], [6, 2], [7, 1], [4, 3], [8, 2]].slice(0, k + 1).flat()], ...(k > 1 ? [["dots", CAP, 3, 33, 4, 33], ["dots", "#a8987a", 3, 34]] : [])], ms: 420 })) },
    // The checks passed: turned to you, the hammer up; ghost-fire goes up out of the keyhole like
    // fireworks and the moss flowers.
    celebrate: { loop: false, frames: [
      P(SPF(...STANDF, -90), { ms: 120 }),
      P(SPF(4, 13, -90), KEY, { dy: -1, ms: 160 }),
      P(SPF(4, 11, -90), KEYW, { head: [0, -1], blink: 1, vfx: [["burst", 21, -3, 5, GF], flowers([[5, 12], [24, 12]])], glow: 1, fx: [["note", 26, -5, GF]], ms: 200 }),
      P(SPF(4, 11, -90), KEYW, { head: [0, -1], blink: 1, vfx: [["burst", 12, -6, 6, GFD], ["burst", 26, -2, 4, GF], ["dots", GF2, 16, -8, 30, -8], flowers([[5, 12], [24, 12], [9, 11], [20, 11]])], glow: 1, fx: [["note", 29, -8, STL]], ms: 220 }),
      P(SPF(4, 13, -90), KEY, { vfx: [["burst", 26, -2, 6, GFD], ["dots", GF, 14, -3, 28, -2], flowers([[5, 12], [24, 12], [9, 11], [20, 11]])], fx: [["star", 15, -8, GREEN]], ms: 260 }),
      P(SPF(...STANDF, -90), { ms: 400 }),
    ] },
    // The checks failed: sirens. He goes to stone, face and all, the keyhole dark: nobody here but a
    // statue by a door.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(STATUE, SHUT, k ? { fx: k % 3 === 1 ? [["note", 22, -4, "#8a8494"]] : [] } : { head: [1, -1], fx: [["bang", 13, -8, SIREN]] },
      { vfx: [["dots", k % 2 ? SIREN : COP, 2, 2, 3, 2, 2, 3, 3, 3], ["dots", k % 2 ? COP : SIREN, 28, 2, 29, 2, 28, 3, 29, 3]], ms: 200 })) },
    // An answer about to run out of time: turned to you, he raps the hammer on the ground, the keyhole
    // beats amber and the keys shake at his belt.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => P(SPF(3, k % 2 ? 18 : 20, -90), k % 2 ? AMB : {}, {
      vfx: [...(k % 2 ? [] : [["puff", 4, 35, 1]]), ["dots", IRON, 9 + (k % 2), 27, 11 - (k % 2), 28]], fx: [B(13, -8)], ms: 200 })) },
    // His crew at work beside him: the gargoyle, then the snail, then the raven.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  // His bird in the flight: the slender-billed vulture, stone chips and moss falling behind it.
  BIRDS[NAME] = {
    id: "gyps-tenuirostris", edge: [GFD], essence: [GF, STL], trail: [STL, MOS, GFD],
    colours: () => ({}),
    marks: () => {},
    aura: (nx, ny, w, f) => [["dots", STL, ...scatter(nx, ny + 4, w / 2, 6, 4, f % 5)], ["dots", MOS, ...scatter(nx, ny + 5, w / 2 - 2, 5, 3, 40 + (f % 5))]],
  };
  HEADS[NAME] = { rows: [
    "..hhjj...", ".hjJJjh..", "hjjjfjhDE", ".hjjjjhEB", "..kSTSk..", "..kkkk...",
  ], pal: { h: "#2a282e", j: "#48464e", J: "#6a6872", f: GF, D: "#56535e", E: "#a6a2ac", B: "#d8ceb8", k: STK, S: STM, T: STL } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
