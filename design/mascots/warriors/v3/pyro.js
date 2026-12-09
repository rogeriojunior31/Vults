// Era I. The Ash Pyromancer's own clips, every one of them here. Who he is, in every clip: a hot-headed
// showman and a prankster, quick to flare up and quick to laugh. His fire is his mood: it shrinks to a
// candle when he thinks, roars when he is startled or proud, turns blue when he is angry, gutters to
// coals when he sleeps and sputters when things go wrong. At rest it burns in his raised hand; when that
// hand has other work he lets it go out, or carries it ("bare", core.js), and the clips that speak to you
// turn his hood to you ("front"). He would rather show than tell, so his signs are written in fire. His
// crew is a little forge: Cinder, a fire imp, works the bellows; Soot, a salamander, carries the coal;
// Wick, a moth, lights the candles.
// Lib colours other warriors' files use too.
const FIRE = "#fbb43a", EMB = "#ec6a1e", CRIMSON = "#a8261a", SMOKE = "#7c7b86", ASH = "#55545f";
{
  const NAME = "Ash Pyromancer";
  const HOT = "#fff1a8", WHITE = "#ffffff", SOOT = "#6a6070", COP = "#3a6aff", SIREN = "#ff4a5a", GREEN = "#7ad86a";
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});

  // His fire, drawn free so it can move, grow and change colour: a candle (1), the flame he carries (2)
  // or a roar (3), its base centred on (cx, by); k sways its tip.
  const FIREP = { R: CRIMSON, O: EMB, Y: FIRE, W: HOT };
  const HOTP = { R: EMB, O: FIRE, Y: HOT, W: WHITE };
  const BLUEP = { R: "#1a3a8a", O: "#3a6aff", Y: "#8ab4ff", W: WHITE };
  const DIMP = { R: "#3a1612", O: "#5a1c16", Y: CRIMSON, W: EMB };
  const FLAMES = {
    1: [[".Y.", "OWO", ".O."], ["..Y", "OWO", ".O."]],
    2: [["..R..", ".ROR.", ".OYO.", "ROYYR", "OYWYO", "ROYOR", ".ROR."], ["...R.", "..ROR", ".OYO.", "ROYYR", "OYWYO", "ROYOR", ".ROR."]],
    3: [["...R...", "..ROR..", ".ROYOR.", ".OYYYO.", "ROYWWYR", "OYWWWYO", "ROYWYOR", ".ROYOR.", "..ROR.."],
      ["....R..", "...ROR.", ".ROYOR.", ".OYYYO.", "ROYWWYR", "OYWWWYO", "ROYWYOR", ".ROYOR.", "..ROR.."]],
  };
  const fire = (cx, by, size, k = 0, pal = FIREP) => {
    const rows = FLAMES[size][k % 2];
    return pix(cx - (rows[0].length >> 1), by - rows.length + 1, rows, pal);
  };
  const glowAt = (x, y, r, pal = FIREP) => ({ lamp: { x, y, r, c: pal === BLUEP ? "#6a8aff" : pal === DIMP ? "#a04020" : "#ffa040" } });

  // His arms: a sleeve a step lighter than the robe, 3 px, and a leather hand; `up` shows the palm.
  const arm = (sx, sy, drop) => (x, y, up) => ({ drop, draw: [["sleeve", sx, sy, x, y, "pyroS", null, 1], ["glove", x, y, "leather", up]] });
  const RH = arm(19, 13, { chars: "An", rows: [13, 21], cols: [19, 22] });
  const LH = arm(5, 14, { chars: "an", rows: [14, 20], cols: [3, 7] });
  const BARE = { side: "bare", lamp: null }, FRONT = { side: "front", lamp: null };
  // The burning hand: the palm up at (hx, hy), the fire standing on it.
  const FH = (hx, hy, size = 2, k = 0, pal = FIREP) => P(RH(hx, hy, 1), { vfx: fire(hx, hy - 2, size, k, pal) }, glowAt(hx, hy - 2 - size * 2, 8 + size * 3, pal));
  const REST = [25, 12]; // where the drawn hand holds it
  const SOOTY = { recolor: { w: SOOT } };

  // Props.
  const PSCROLL = { p: "#e8dcb8", l: "#a08a60", r: "#6b4a2a", e: EMB, k: "#3a1612" };
  const scroll = (burn) => pix(9, 13, ["rrrrrr", "plplpp", "pplplp", "plpplp", burn === 2 ? "pplpkk" : burn ? "pplpee" : "pplplp", "rrrrrr"], PSCROLL);
  const fireBang = (k) => pix(22, -9, ["YOY", "OYO", "YWY", "OYO", ".Y.", "...", "OYO"].map((r) => (k ? r.replace(/Y/g, "T").replace(/O/g, "Y").replace(/T/g, "O") : r)), FIREP);
  const pool = (cx) => pix(cx - 4, 35, ["ooOOOOoo"], { o: "#4a2a18", O: "#7a4422" });
  const breath = (k) => pix(23, 5, k ? ["...YY.Y.", "..YOWYOY", "YYOWWOOY", "..YOOYY.", "....Y..."] : ["..YY....", ".YOWY...", "YOWWOY..", ".YOOY...", "..Y....."], FIREP);
  // A candle clock: wax marked in hours, burnt down to `h` px, its flame on top.
  const candle = (x, h, k, pal = FIREP) => [...pix(x, 35 - h, Array.from({ length: h }, (_, i) => ((h - i) % 3 === 0 ? "wmw" : "www")), { w: "#e8dcb8", m: CRIMSON }), ...fire(x + 1, 34 - h, 1, k, pal)];
  // "?" traced in the air by a burning finger, `n` of its points lit.
  const ASKP = [[26, 1], [27, 0], [28, 0], [29, 1], [29, 2], [28, 3], [27, 4], [27, 5], [27, 7]];
  const ellipse = (cx, cy, rx, ry, n, of) => Array.from({ length: Math.min(of, n) }, (_, i) => {
    const a = Math.PI - (i / n) * Math.PI * 2;
    return [Math.round(cx + Math.cos(a) * rx), Math.round(cy - Math.sin(a) * ry)];
  }).flat();

  // Attack: a fireball. It gathers on his palm in a ring of runes, swells, and the arm drives it out; it
  // crosses the tile and bursts far off. He catches his flame again.
  ACTIONS[NAME] = [
    P(BARE, RH(24, 12, 1), { vfx: [["ring", 24, 8, 4, 4, EMB, true]], draw: [["ball", 24, 8, 1]], ...glowAt(24, 8, 10), ms: 200 }),
    P(BARE, RH(24, 12, 1), { vfx: [["ring", 24, 7, 6, 6, FIRE, true]], draw: [["ball", 24, 7, 2]], ...glowAt(24, 7, 13), ms: 200 }),
    P(BARE, RH(23, 11, 1), { lean: -1, vfx: [["ring", 23, 6, 7, 7, HOT, true], ["ring", 23, 6, 5, 5, EMB, false]], draw: [["ball", 23, 6, 3]], ...glowAt(23, 6, 16), glow: 1, ms: 220 }),
    P(BARE, RH(28, 11), { lean: 1, draw: [["ball", 34, 10, 3]], vfx: [["trail", 24, 7, 31, 10, EMB]], ...glowAt(32, 10, 12), ms: 70 }),
    P(BARE, RH(28, 11), { lean: 1, draw: [["ball", 43, 11, 3]], vfx: [["trail", 32, 10, 40, 11, EMB]], ms: 70 }),
    P(BARE, RH(27, 11), { draw: [["ball", 51, 13, 3]], vfx: [["trail", 41, 11, 48, 13, CRIMSON]], ms: 70 }),
    P(BARE, RH(27, 11), { vfx: [["burst", 55, 14, 6, EMB], ["ring", 55, 14, 4, 4, FIRE, false]], ms: 110 }),
    P(BARE, RH(26, 12), { vfx: [["ring", 55, 14, 7, 7, CRIMSON, true], ["puff", 55, 14, 3]], ms: 160 }),
    P(BARE, FH(...REST, 1), { vfx: [["puff", 55, 13, 4]], ms: 220 }),
    { ms: 380 },
  ];

  // Running a command: a stride under the robe, the flame streaming back.
  RUN[NAME] = { back: { rows: [35, 35], cols: [5, 10] }, front: { rows: [35, 35], cols: [12, 18] }, hem: [29, 34], top: 22, dust: [6, 14] };

  // Idle: he plays with the fire. An ember hops off the flame and back, then the flame sinks to coals and
  // roars up again.
  IDLE[NAME] = idleOf([
    { draw: [["ball", 26, -2, 1]], lamp: { x: 26, y: -2, r: 6, c: "#ffa040" }, head: [1, 0], ms: 140 },
    { draw: [["ball", 29, -4, 1]], lamp: { x: 29, y: -4, r: 6, c: "#ffa040" }, head: [1, 0], ms: 140 },
    { draw: [["ball", 31, -2, 1]], lamp: { x: 31, y: -2, r: 6, c: "#ffa040" }, head: [1, 0], ms: 140 },
    { draw: [["ball", 29, 0, 1]], lamp: { x: 29, y: 0, r: 6, c: "#ffa040" }, head: [1, 0], ms: 140 },
    { fx: [["spark", 26, 0]], head: [1, 0], ms: 260 },
    { recolor: DIMP, ms: 420 },
    { recolor: { R: "#3a1612", O: "#3a1612", Y: "#5a1c16", W: CRIMSON }, vfx: [["puff", 25, -2, 1]], blink: 1, ms: 360 },
    { gear: [0, -1], recolor: HOTP, vfx: [["burst", 25, -1, 3, FIRE]], glow: 1, ms: 160 },
    { gear: [0, -1], recolor: { O: FIRE, Y: HOT }, fx: [["spark", 22, -3], ["dot", 28, -4]], ms: 220 },
  ]);

  // Done: he sets his other hand on fire too, and both blaze together in a shower of sparks.
  const LUP = LH(4, 9, 1);
  DONE[NAME] = [
    { recolor: { O: FIRE, Y: HOT }, gear: [0, -1], ms: 160 },
    P(LUP, { fx: [["spark", 4, 5]], ms: 110 }),
    P(LUP, { vfx: fire(4, 7, 1), ...glowAt(4, 5, 8), ms: 110 }),
    P(LUP, { vfx: fire(4, 7, 2), ...glowAt(4, 3, 11), ms: 110 }),
    P(LUP, { vfx: [...fire(4, 7, 3, 0, HOTP), ["burst", 4, -4, 4, EMB], ["burst", 25, -2, 4, EMB]], recolor: HOTP, ...glowAt(14, 2, 18), glow: 1, ms: 140 }),
    P(LUP, { vfx: [...fire(4, 7, 3, 1, HOTP), ["ring", 4, 0, 5, 5, FIRE, true], ["ring", 25, 1, 5, 5, FIRE, true], ["dots", HOT, 1, -6, 7, -7, 22, -5, 27, -6]], recolor: HOTP, ...glowAt(14, 2, 18), glow: 1, ms: 200 }),
    P(LUP, { vfx: [...fire(4, 7, 2), ["dots", FIRE, 0, -9, 7, -10, 21, -8, 27, -9], ["dots", EMB, 4, -12, 24, -11]], ...glowAt(14, 2, 16), glow: 1, ms: 220 }),
    P(LUP, { vfx: [...fire(4, 7, 2, 1), ["dots", CRIMSON, 3, -14, 25, -13]], ...glowAt(14, 2, 16), glow: 1, ms: 500 }),
    P(LUP, { vfx: fire(4, 7, 2), ...glowAt(14, 2, 15), ms: 500 }),
  ];

  // Sleep: the hand sinks to his chest and the fire gutters to coals in it; its smoke rises with his breath.
  SLEEP[NAME] = [0, 1, 2, 3].map((k) => P(BARE, RH(20, 19, 1), { head: [0, 1], band: k % 2 ? 0 : 1, blink: 1, fx: k % 2 ? ZZ(12, -7) : Z(12, -7),
    vfx: [...fire(20, 17, 1, k, DIMP), ["puff", 21 + (k % 2), 13 - k * 2, 1]], ...glowAt(20, 16, 6, DIMP), ms: 1300 }));

  // Approval: turned to you, he lifts the fire and it rises out of his hand into a burning "!" that waits.
  APPROVAL[NAME] = [
    P(FRONT, FH(23, 9, 2), { dy: -1, ms: 140 }),
    P(FRONT, RH(23, 8, 1), { vfx: fireBang(0), ...glowAt(23, -3, 12), ms: 110 }),
    P(FRONT, RH(23, 8, 1), { vfx: fireBang(1), ...glowAt(23, -3, 12), glow: 1, ms: 300 }),
    P(FRONT, RH(23, 8, 1), { vfx: fireBang(0), ...glowAt(23, -3, 13), glow: 1, ms: 300 }),
    P(FRONT, RH(23, 8, 1), { vfx: fireBang(1), ...glowAt(23, -3, 12), glow: 1, ms: 300 }),
    P(FRONT, RH(23, 8, 1), { blink: 1, vfx: fireBang(0), ms: 120 }),
  ];

  // Search: he lowers the burning hand like a torch and walks its light along the ground; at last an
  // ember glints back at him.
  const torch = (hx, hy) => P(BARE, RH(hx, hy), { vfx: fire(hx, hy - 2, 2, hx % 2) }, glowAt(hx, hy + 6, 12));
  SEARCH[NAME] = [
    P(torch(26, 22), { head: [1, 1], lean: 1, vfx: pool(27), ms: 360 }),
    P(torch(28, 24), { head: [2, 1], lean: 1, vfx: pool(30), ms: 360 }),
    P(torch(26, 22), { head: [1, 1], lean: 1, vfx: pool(27), ms: 260 }),
    P(torch(23, 23), { head: [0, 1], vfx: pool(23), ms: 360 }),
    P(torch(23, 23), { head: [0, 1], blink: 1, vfx: pool(23), ms: 120 }),
    P(torch(28, 24), { head: [2, 1], lean: 1, vfx: [...pool(30), ["dots", HOT, 32, 35], ["dots", FIRE, 31, 35, 33, 35]], fx: [["star", 32, 31]], ms: 420 }),
    P(torch(28, 24), { head: [2, 1], lean: 1, vfx: [...pool(30), ["dots", FIRE, 32, 35]], fx: [["bang", 18, -5, FIRE]], ms: 400 }),
  ];

  // Fail: the flame sputters, he shakes it, and it backfires in his face: a black puff, a sooty face,
  // a cough of smoke, and he sinks with his empty hand smoking.
  FAIL[NAME] = [
    P(BARE, FH(...REST, 2, 0, DIMP), { ms: 160 }),
    P(BARE, FH(26, 12, 1, 1, DIMP), { dx: 1, ms: 90 }),
    P(BARE, FH(24, 12, 1, 0, DIMP), { dx: -1, ms: 90 }),
    P(BARE, RH(24, 11, 1), { vfx: [["burst", 22, 6, 4, EMB]], recolor: { w: SOOT }, fx: [["bang", 12, -7]], glow: 1, ms: 90 }),
    P(BARE, RH(24, 11, 1), { vfx: [["puff", 21, 5, 4]], ...SOOTY, dx: -1, head: [-1, 0], blink: 1, ms: 140 }),
    P(BARE, RH(22, 15), { vfx: [["puff", 18, 1, 3]], ...SOOTY, dx: -2, head: [-1, 0], blink: 1, ms: 160 }),
    ...SHAKE(P(BARE, RH(22, 15), { ...SOOTY, dx: -2, sink: { by: 3 }, vfx: [["puff", 24, 6, 1]], blink: 1 }), 4, 80),
    ...DOWN(10, -1, P(BARE, RH(21, 19), { ...SOOTY, dx: -2, sink: { by: 5 }, vfx: [["puff", 22, 14, 1], ["dots", ASH, 22, 17]] })),
  ];

  // Hello: turned to you, he flicks a spark up over his head and it bursts like a small firework.
  HELLO[NAME] = [
    P(FRONT, FH(23, 11, 2), { ms: 160 }),
    P(FRONT, FH(23, 8, 2, 1, HOTP), { vfx: [["dots", FIRE, 23, -1, 23, -2]], ms: 110 }),
    P(FRONT, RH(23, 8, 1), { vfx: [["dots", FIRE, 22, -6, 22, -7], ["dots", EMB, 23, -4]], ms: 110 }),
    P(FRONT, RH(23, 8, 1), { head: [0, -1], vfx: [["burst", 21, -7, 4, FIRE]], ...glowAt(21, -6, 14), glow: 1, ms: 160 }),
    P(FRONT, RH(23, 8, 1), { head: [0, -1], vfx: [["burst", 21, -7, 6, EMB], ["dots", HOT, 21, -7]], ...glowAt(21, -6, 12), ms: 160 }),
    P(FRONT, FH(23, 10, 1), { head: [0, -1], blink: 1, vfx: [["dots", FIRE, 14, -3, 28, -3, 17, -1, 25, -1], ["dots", EMB, 14, -2, 28, -2, 17, 0, 25, 0]], ms: 200 }),
    P(FRONT, FH(23, 10, 2), { vfx: [["dots", CRIMSON, 13, 2, 29, 2, 16, 4, 26, 4]], ms: 200 }),
    P(FRONT, FH(23, 10, 2, 1), { vfx: [["dots", ASH, 12, 6, 30, 6]], ms: 220 }), { ms: 400 },
  ];

  // His crew: a little forge on the right of him. Cinder, a fire imp, jumps on the bellows and the
  // brazier flares with each pump; two adds Soot, a black salamander with orange spots, carrying lumps
  // of coal from the pile to the brazier; three adds Wick, a pale moth, lighting a row of candles one by
  // one. The subagent clip is Cinder hopping out of his flame and running to light the brazier.
  const IMP = { Y: HOT, O: EMB, R: CRIMSON, k: "#1e1a1e" };
  const imp = (x, y, k) => pix(x, y, k ? ["..Y..", ".YOY.", "OkOkO", ".OOO.", "O...O"] : ["..Y..", ".YOY.", "OkOkO", ".OOO.", ".O.O."], IMP);
  const brazier = (n, k) => [...pix(41, 30, ["kRORYRk", ".kkkkk.", "..k.k..", ".k...k.", "k.....k"], { k: "#3a3a44", R: CRIMSON, O: EMB, Y: FIRE }),
    ...(n ? fire(44, 29, n, k) : [])];
  const bellows = (k) => pix(35, 30, k ? ["w....", "wwwwn", "w...."] : ["ww...", "wwwwn", "ww..."], { w: "#6b4a2a", n: "#3a3a44" });
  const coal = pix(29, 32, [".gk.", "gkkg", "kgkkk"], { k: "#2a2630", g: "#5a5a66" });
  const soot = (x, k, load) => [...pix(x, 33, k ? ["..kokkoe", "kk.k..k."] : ["..kokkoe", ".kk..k.k"], { k: "#5a5060", o: EMB, e: FIRE }), ...(load ? [["dots", "#8a8a96", x + 4, 32, x + 5, 32]] : [])];
  const MOTH = { w: "#e8dcb8", b: "#8a7a5a" };
  const wick = (x, y, k) => pix(x, y, k ? ["ww.ww", ".wbw.", "..b.."] : [".w.w.", "wwbww", "..b.."], MOTH);
  const candles = (lit, k) => [0, 1, 2].flatMap((i) => [...pix(50 + i * 4, 32 - i, Array(3 + i).fill("w"), { w: "#e8dcb8" }),
    ...(i < lit ? fire(50 + i * 4, 31 - i, 1, k + i) : [])]);
  const forge = (n, f) => {
    const k = f % 2, out = [...coal, ...brazier(k ? 3 : 2, f), ...bellows(k), ...imp(35, k ? 26 : 25, k)];
    if (k) out.push(["dots", "#9a9aa8", 40, 31]);
    const lamps = [];
    if (n >= 2) { const x = [33, 35, 37, 38, 37, 35, 33, 32][f]; out.push(...soot(x, k, f < 4)); }
    if (n === 3) {
      const lit = Math.min(3, Math.floor(f / 2) + 1), at = [[48, 25], [50, 24], [52, 24], [54, 23], [56, 22], [58, 22], [55, 21], [51, 23]][f];
      out.push(...candles(lit, f), ...wick(at[0], at[1], k));
    }
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => ({ head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0,
    vfx: forge(n, f), ...glowAt(44, 24, 12), fx: n === 3 && f === 6 ? [["note", 50, 8, FIRE]] : [], ms: 220 })) });

  UNIQUE[NAME] = {
    // Thinking: the fire shrinks to a candle in his palm under the beak; his thoughts rise from it as
    // rings of smoke.
    think: { loop: true, frames: [0, 1, 2, 3].map((n) => P(BARE, FH(21, 15, 1, n % 2), { head: [0, 1],
      vfx: [["ring", 22, 8, 1, 1, SMOKE, false], ...(n ? [["ring", 23, 3, 2, 1, SMOKE, false]] : []), ...(n > 1 ? [["ring", 24, -2, 2, 2, ASH, false]] : [])], ms: n === 3 ? 600 : 380 }))
      .concat([P(BARE, FH(21, 15, 1), { head: [0, 1], blink: 1, ms: 140 })]) },
    // Reading: a scroll in his other hand, read by his own light; the corner catches, he blows it out.
    read: { loop: true, frames: [
      P(BARE, LH(10, 16), FH(24, 12, 1), { head: [-1, 1], vfx: scroll(0), ms: 700 }),
      P(BARE, LH(10, 16), FH(24, 12, 1, 1), { head: [-1, 2], vfx: scroll(0), ms: 700 }),
      P(BARE, LH(10, 16), FH(22, 14, 1), { head: [-1, 1], vfx: [...scroll(1), ["dots", FIRE, 14, 16, 15, 15]], fx: [["bang", 12, -7]], ms: 260 }),
      P(BARE, LH(10, 16), FH(24, 12, 1), { head: [-1, 1], vfx: [...scroll(2), ["puff", 15, 15, 1]], blink: 1, ms: 220 }),
      P(BARE, LH(10, 16), FH(24, 12, 1), { head: [-1, 1], vfx: scroll(2), ms: 400 }),
    ] },
    // Asking: a burning finger traces a "?" in the air, and it hangs there, flickering.
    question: { loop: true, frames: [3, 5, 7, 9, 9, 9].map((n, k) => P(BARE, RH(...ASKP[Math.min(n, 9) - 1].map((v, i) => v + (i ? 2 : 0)), 1), { head: [1, -1], blink: k === 4 ? 1 : 0,
      vfx: [["dots", k > 3 && k % 2 ? EMB : FIRE, ...ASKP.slice(0, n).flat()]], ...glowAt(27, 3, 9), ms: k < 3 ? 200 : 360 })) },
    // Listening: turned to you, the flame held up leans toward the sound, and the sound comes in as heat.
    listen: { loop: true, frames: [
      P(FRONT, FH(23, 9, 2), { vfx: [["arc", 38, 4, 6, 140, 220, CRIMSON, 1]], ms: 240 }),
      P(FRONT, FH(23, 9, 2, 1), { lean: 1, vfx: [["arc", 38, 4, 6, 140, 220, CRIMSON, 1], ["arc", 38, 4, 3, 145, 215, EMB, 1]], ms: 240 }),
      P(FRONT, FH(23, 9, 2, 1, HOTP), { lean: 1, vfx: [["arc", 38, 4, 3, 145, 215, EMB, 1]], glow: 1, ms: 500 }),
      P(FRONT, FH(23, 9, 2), { blink: 1, ms: 120 }),
    ] },
    // Speaking: turned to you, every word comes out of the beak with a little tongue of fire.
    speak: { loop: true, frames: [
      P(FRONT, FH(23, 11, 1), { fx: [["talk", 20, -5, FIRE]], vfx: [["dots", FIRE, 13, 11, 14, 12]], ms: 160 }),
      P(FRONT, FH(23, 11, 1, 1), { band: 1, fx: [["talk", 20, -5, EMB]], vfx: [["dots", EMB, 14, 11]], ms: 140 }),
      P(FRONT, FH(24, 9, 2), { fx: [["talk", 20, -5, FIRE]], vfx: [["dots", FIRE, 13, 11, 14, 12, 13, 13]], ms: 160 }),
      P(FRONT, FH(23, 11, 1), { blink: 1, ms: 110 }), P(FRONT, FH(23, 11, 1), { ms: 300 }),
    ] },
    // Dancing: he juggles three embers over his head, both hands tossing, stepping side to side.
    dance: { loop: true, frames: [
      P(BARE, LH(6, 8, 1), RH(23, 10, 1), { dx: -1, draw: [["ball", 21, -2, 1], ["ball", 14, -7, 1], ["ball", 7, 4, 1]], ...glowAt(14, -2, 12), ms: 180 }),
      P(BARE, LH(7, 10, 1), RH(22, 8, 1), { draw: [["ball", 19, -6, 1], ["ball", 9, -6, 1], ["ball", 22, 4, 1]], ...glowAt(14, -2, 12), ms: 180 }),
      P(BARE, LH(6, 8, 1), RH(23, 10, 1), { dx: 1, draw: [["ball", 14, -7, 1], ["ball", 7, -2, 1], ["ball", 21, 4, 1]], ...glowAt(14, -2, 12), ms: 180 }),
      P(BARE, LH(7, 10, 1), RH(22, 8, 1), { draw: [["ball", 9, -6, 1], ["ball", 7, 4, 1], ["ball", 19, -6, 1]], ...glowAt(14, -2, 12), ms: 180 }),
    ] },
    // Swallowing (a dropped file): a fire-eater's trick. The flame goes to his beak and down; his throat
    // glows, smoke comes out, and the fire comes back up into his hand.
    swallow: { loop: false, frames: [
      P(BARE, FH(24, 10, 2), { head: [0, -1], ms: 220 }),
      P(BARE, FH(23, 9, 1), { head: [0, -1], ms: 160 }),
      P(BARE, RH(23, 10, 1), { head: [0, -1], band: 1, recolor: { B: EMB }, ms: 260 }),
      P(BARE, RH(23, 12, 1), { recolor: { B: CRIMSON, d: CRIMSON }, glow: 1, ...glowAt(18, 11, 8), ms: 200 }),
      P(BARE, RH(23, 12, 1), { vfx: [["puff", 23, 6, 1]], ms: 200 }),
      P(BARE, RH(23, 12, 1), { vfx: [["puff", 25, 3, 2]], blink: 1, ms: 220 }),
      P(BARE, FH(...REST, 1), { vfx: [["puff", 27, 0, 1]], ms: 160 }), { ms: 400 },
    ] },
    // Preening: stray embers have caught on his robe; he pats each one out and it goes up as smoke.
    preen: { loop: false, frames: [
      P(BARE, FH(...REST, 2), { head: [-1, 1], vfx: [["dots", FIRE, 8, 23, 11, 27, 7, 30, 12, 26], ["dots", EMB, 9, 23, 12, 27, 8, 30, 7, 31]], fx: [["bang", 6, -6, EMB]], ms: 360 }),
      P(BARE, FH(...REST, 1), LH(8, 22), { head: [-1, 1], vfx: [["puff", 9, 20, 2], ["dots", FIRE, 11, 27, 7, 30], ["dots", EMB, 12, 27, 8, 30]], ms: 200 }),
      P(BARE, FH(...REST, 1), LH(11, 26), { head: [-1, 1], vfx: [["puff", 12, 24, 2], ["dots", FIRE, 7, 30], ["dots", EMB, 8, 30]], ms: 200 }),
      P(BARE, FH(...REST, 1), LH(7, 29), { head: [-1, 1], vfx: [["puff", 6, 27, 2], ["puff", 11, 21, 1]], ms: 200 }),
      P(BARE, FH(...REST, 2), { head: [-1, 1], vfx: [["puff", 9, 24, 1], ["dots", ASH, 4, 33, 12, 34]], blink: 1, ms: 220 }),
      { vfx: [["dots", ASH, 5, 35, 11, 35]], ms: 400 },
    ] },
    // Startled: the flame roars up out of his hand; he jumps, and comes down with a sooty face, smoking.
    startle: { loop: false, frames: [
      P(BARE, FH(25, 11, 3, 0, HOTP), { dy: -2, vfx: [["burst", 25, -3, 5, EMB]], fx: [["bang", 12, -8]], glow: 1, ms: 120 }),
      P(BARE, FH(26, 12, 3, 1, HOTP), { lean: -1, vfx: [["burst", 26, -2, 3, FIRE]], ...SOOTY, fx: [["bang", 12, -6]], glow: 1, ms: 140 }),
      P(BARE, FH(...REST, 1), { ...SOOTY, vfx: [["puff", 14, -2, 2]], fx: [["bang", 12, -6]], ms: 260 }),
      P(BARE, FH(...REST, 1), { ...SOOTY, vfx: [["puff", 16, -5, 1]], blink: 1, ms: 160 }),
      P(BARE, FH(...REST, 2), { ...SOOTY, ms: 300 }), { ms: 300 },
    ] },
    // Basking: he rounds his fire into a little sun and lifts it high, eyes shut, warmed by his own light.
    sun: { loop: true, frames: [0, 1].map((k) => P(BARE, RH(23, 6, 1), { head: [0, -1], lean: -1, blink: 1, band: k, draw: [["ball", 23, 0, 3]],
      vfx: [["ring", 23, 0, 5 + k, 5 + k, k ? EMB : FIRE, true]], ...glowAt(23, 0, 16 + k * 2), glow: 1, ms: 700 })) },
    // Threatening: his fire roars blue, the hottest kind; his eyes go blue with it and he trembles.
    threat: { loop: true, frames: [
      P(BARE, FH(25, 11, 3, 0, BLUEP), { lean: 1, recolor: { e: "#8ab4ff" }, glow: 1, ms: 420 }),
      P(BARE, FH(25, 11, 3, 1, BLUEP), { lean: 1, dx: 1, recolor: { e: "#8ab4ff" }, fx: [["vein", 20, -5]], glow: 1, ms: 80 }),
      P(BARE, FH(25, 11, 3, 0, BLUEP), { lean: 1, dx: -1, recolor: { e: "#8ab4ff" }, fx: [["vein", 20, -5]], glow: 1, ms: 80 }),
      P(BARE, FH(25, 10, 3, 1, BLUEP), { lean: 1, recolor: { e: "#8ab4ff" }, vfx: [["burst", 25, -4, 3, "#8ab4ff"]], glow: 1, ms: 300 }),
    ] },
    // Gaping: a yawn that ends in a little breath of fire.
    gape: { loop: true, frames: [
      { head: [0, -1], lean: -1, blink: 1, ms: 300 },
      { head: [0, -1], lean: -1, blink: 1, draw: [["ball", 23, 6, 1]], ms: 200 },
      P(BARE, FH(21, 17, 1), { head: [0, -1], lean: -1, blink: 1, vfx: breath(0), ...glowAt(29, 4, 12), ms: 220 }),
      P(BARE, FH(21, 17, 1), { head: [0, -1], lean: -1, blink: 1, vfx: breath(1), ...glowAt(31, 4, 14), ms: 220 }),
      P(BARE, FH(21, 17, 1), { head: [0, -1], vfx: [["puff", 31, 2, 2]], ms: 260 }),
      { band: 1, ms: 200 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Editing: a burning fingertip writes runes into the air, one stroke at a time, sparks flying.
    edit: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((n) => {
      const STROKES = [[24, 18, 24, 23], [24, 18, 27, 18], [24, 21, 26, 21], [29, 18, 29, 23], [29, 23, 32, 23], [32, 18, 32, 23]];
      const [, , x, y] = STROKES[n];
      return P(BARE, RH(x, y + 1), { head: [1, 1], vfx: [...STROKES.slice(0, n + 1).flatMap(([a, b, c, d]) => [["trail", a, b, c, d, EMB], ["dots", FIRE, a, b, c, d]]), ...fire(x, y - 1, 1, n)],
        fx: n % 2 ? [["spark", x + 2, y - 2]] : [], ...glowAt(28, 20, 10), blink: n === 5 ? 1 : 0, ms: n === 5 ? 300 : 160 });
    }) },
    // Planning: he holds the fire low and a ring of fire runes writes itself round him on the ground,
    // then it catches.
    plan: { loop: true, frames: [4, 8, 12, 16, 16].map((n, k) => P(BARE, FH(23, 20, k === 4 ? 2 : 1), {
      head: [0, 2], vfx: [["dots", k === 4 ? FIRE : EMB, ...ellipse(14, 34, 11, 2, 16, n)], ...(k === 4 ? [["dots", HOT, 3, 34, 25, 34, 14, 36]] : [])],
      ...(k === 4 ? glowAt(14, 34, 12) : {}), blink: k === 4 ? 0 : 1, ms: k === 4 ? 420 : 240,
    })) },
    // A helper sent: the fire flares, Cinder the imp hops out of it, bounds down and across, and jumps
    // into the cold brazier; it lights. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      P(BARE, FH(...REST, 2, 0, HOTP), { vfx: [...coal, ...brazier(0)], glow: 1, ms: 200 }),
      ...[[25, 2], [29, 6], [32, 14], [34, 24], [37, 23], [40, 22]].map(([x, y], k) => P(BARE, FH(...REST, 1), { head: [1, k > 2 ? 1 : 0], vfx: [...coal, ...brazier(0), ...imp(x, y, k % 2)], ms: 130 })),
      P(BARE, FH(...REST, 1), { head: [1, 1], vfx: [...coal, ...brazier(1), ["burst", 44, 27, 3, FIRE]], ...glowAt(44, 26, 10), ms: 200 }),
      P(BARE, FH(...REST, 2), { head: [1, 1], vfx: [...coal, ...brazier(2), ...imp(35, 25, 0), ...bellows(0)], ...glowAt(44, 24, 12), ms: 260 }),
      P(BARE, FH(...REST, 2), { head: [1, 0], vfx: [...coal, ...brazier(3, 1), ...imp(35, 26, 1), ...bellows(1)], ...glowAt(44, 24, 12), ms: 400 }),
    ] },
    // The web: he sends a flare up out of his hand; it bursts, and a far fire answers it.
    web: { loop: true, frames: [
      P(BARE, FH(24, 9, 2, 0, HOTP), { glow: 1, ms: 200 }),
      P(BARE, RH(24, 9, 1), { vfx: [["trail", 24, 4, 27, -6, FIRE]], ms: 90 }),
      P(BARE, RH(24, 9, 1), { vfx: [["burst", 27, -6, 3, EMB]], ...glowAt(27, -6, 10), ms: 220 }),
      P(BARE, FH(...REST, 1), { head: [1, -1], vfx: [["dots", ASH, 26, -3, 28, -1]], ms: 300 }),
      P(BARE, FH(...REST, 1), { head: [1, -1], vfx: [["dots", CRIMSON, 34, 2], ["dots", FIRE, 34, 1]], ms: 160 }),
      P(BARE, FH(...REST, 1), { head: [1, -1], vfx: [["dots", EMB, 34, 2, 33, 1, 35, 1], ["dots", HOT, 34, 0]], fx: [["star", 32, -4, FIRE]], ms: 360 }),
      P(BARE, FH(...REST, 2), { blink: 1, ms: 200 }),
    ] },

    // Context nearly full: turned to you, the fire in his hand swells past what he can hold; he braces it
    // with both hands, the arms shaking, sweat flying, and sinks under the heat.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => P(FRONT, RH(22, 12 + (n > 1 ? 1 : 0), 1), LH(n > 0 ? 18 : 6, n > 0 ? 13 : 20, 1), {
      vfx: [...fire(20, 10 + (n > 1 ? 1 : 0), n ? 3 : 2, n, n > 2 ? HOTP : FIREP), ...(n > 1 ? [["dots", "#8ab4ff", 9, 1, 8, 3]] : [])],
      ...(n > 1 ? { sink: { by: n - 1 }, band: 1 } : {}), dx: n === 3 ? 1 : 0, ...glowAt(20, 4, 14 + n), glow: n > 1 ? 1 : 0, ms: n === 3 ? 500 : 360 })) },
    // A tool failed and the job goes on: the flame sputters out in a puff; he snaps his fingers once,
    // twice, and it catches again.
    stumble: { loop: false, frames: [
      P(BARE, FH(...REST, 2), { ms: 140 }),
      P(BARE, FH(...REST, 1, 1, DIMP), { ms: 100 }),
      P(BARE, RH(...REST, 1), { vfx: [["puff", 25, 7, 2]], fx: [["bang", 12, -6]], ms: 220 }),
      P(BARE, RH(25, 11), { head: [1, 0], vfx: [["dots", ASH, 25, 5]], ms: 160 }),
      P(BARE, RH(25, 11), { head: [1, 0], fx: [["spark", 26, 8]], ms: 120 }),
      P(BARE, RH(25, 11), { head: [1, 0], ms: 160 }),
      P(BARE, FH(...REST, 1), { head: [1, 0], fx: [["star", 27, 6]], ms: 140 }),
      P(BARE, FH(...REST, 2), { ms: 400 }),
    ] },
    // Before he sleeps: both arms stretch up, his beak wide; the fire shrinks with the yawn to a candle,
    // and the hand drifts down to his chest.
    yawn: { loop: false, frames: [
      P(BARE, FH(...REST, 2), { ms: 160 }),
      P(BARE, FH(24, 6, 1), LH(5, 7), { head: [0, -1], lean: -1, blink: 1, vfx: [["dots", "#c98d50", 22, 9, 23, 10]], ms: 600 }),
      P(BARE, FH(24, 5, 1, 1), LH(5, 6), { head: [0, -1], lean: -1, blink: 1, ms: 300 }),
      P(BARE, FH(21, 16, 1, 0, DIMP), { blink: 1, ms: 300 }),
      P(BARE, FH(20, 19, 1, 1, DIMP), { head: [0, 1], band: 1, blink: 1, ms: 900 }),
    ] },
    // The user stopped him: turned to you, he closes his fist on the flame; it goes out in a puff of
    // smoke, and his other hand comes up open: all right, stopping.
    stopped: { loop: false, frames: [
      P(FRONT, FH(23, 11, 2), { ms: 160 }),
      P(FRONT, RH(23, 11), { vfx: [["puff", 23, 7, 2]], fx: [["bang", 12, -7]], ms: 220 }),
      P(FRONT, RH(23, 11), LH(4, 8, 1), { vfx: [["puff", 24, 4, 1]], ms: 400 }),
      P(FRONT, RH(23, 11), LH(4, 8, 1), { head: [0, 1], vfx: [["dots", SMOKE, 25, 1]], ms: 260 }),
      P(FRONT, RH(23, 11), LH(4, 8, 1), { ms: 500 }),
      { side: "front", lamp: null, ms: 700 },
    ] },
    // Out of turns until the plan resets: a candle clock burns down at his feet, marked in hours; he leans
    // on nothing, drumming his fingers on his arm, the flame in his hand turned down to wait.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(BARE, FH(16, 18, 1, k), { head: [1, 2], blink: k === 5 ? 1 : 0,
      vfx: [...candle(25, 9 - Math.floor(k / 2), k), ...(k % 2 ? [["dots", "#a87a50", 9, 17]] : [])], ...glowAt(26, 26, 8), ms: 360 })) },
    // The checks passed: turned to you, both hands up, he throws fire into the sky and it bursts into
    // fireworks, one after another.
    celebrate: { loop: false, frames: [
      P(FRONT, FH(23, 11, 2), { ms: 120 }),
      P(FRONT, FH(23, 5, 2, 1, HOTP), LH(4, 5, 1), { vfx: fire(4, 3, 2), ...glowAt(14, 0, 16), glow: 1, ms: 160 }),
      P(FRONT, RH(23, 5, 1), LH(4, 5, 1), { dy: -1, vfx: [["trail", 22, 2, 20, -6, FIRE], ["trail", 5, 2, 7, -6, FIRE]], ms: 110 }),
      P(FRONT, RH(23, 5, 1), LH(4, 5, 1), { vfx: [["burst", 20, -8, 5, FIRE], ["burst", 7, -7, 4, EMB]], ...glowAt(14, -6, 18), glow: 1, ms: 200 }),
      P(FRONT, RH(23, 5, 1), LH(4, 5, 1), { vfx: [["burst", 20, -8, 7, EMB], ["burst", 7, -7, 6, CRIMSON], ["dots", HOT, 20, -8, 7, -7]], fx: [["note", 26, -5, FIRE]], ms: 200 }),
      P(FRONT, FH(23, 6, 2), LH(4, 6, 1), { vfx: [["dots", FIRE, 14, -2, 28, -1, 2, -1, 11, 0], ["dots", EMB, 17, 1, 25, 2, 5, 2]], fx: [["star", 14, -8, GREEN]], ms: 260 }),
      P(FRONT, FH(23, 11, 2), { vfx: [["dots", ASH, 13, 6, 27, 7, 4, 7]], ms: 400 }),
    ] },
    // The checks failed: sirens. He hides the fire behind his back and whistles, all innocence, while
    // smoke curls up behind him and the lights sweep red and blue.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...(k ? { side: "bare", head: [-1, -1], fx: [["note", 3, -4, "#e8dcb8"]] } : { head: [1, -1], fx: [["bang", 12, -8, SIREN]] }),
      vfx: [["dots", k % 2 ? SIREN : COP, 2, 2, 3, 2, 2, 3, 3, 3], ["dots", k % 2 ? COP : SIREN, 25, 2, 26, 2, 25, 3, 26, 3], ...(k ? [["puff", 1 + (k % 2), 16 - k * 2, 1]] : [])],
      lamp: { x: k % 2 ? 0 : 28, y: 6, r: 11, c: k % 2 ? COP : SIREN }, ms: 200 })) },
    // An answer about to run out of time: turned to you, he holds up a candle stub nearly burnt to
    // nothing, its flame sputtering, and taps his foot.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => P(FRONT, RH(23, 9, 1), { legs: k % 2 ? [{ rows: [35, 35], cols: [13, 18], dy: -1 }] : [],
      vfx: [...pix(22, 6, ["www"], { w: "#e8dcb8" }), ...fire(23, 5, 1, k, k % 2 ? DIMP : FIREP)], fx: [B(27, -8)], ...glowAt(23, 4, 8), ms: 200 })) },
    // His forge at work beside him: Cinder, then Soot, then Wick.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };
}
