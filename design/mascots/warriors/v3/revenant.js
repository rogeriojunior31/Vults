// Era III. The Barrow Revenant's own clips: a cape vulture's bones that would not stay buried. He
// hauls his own coffin on his back by a grave chain gripped at his breast; the fire in him burns low
// between three ribs, and his skull sits loose under a rusted kettle helm. His jokes are his body and
// his burden: the skull, the jaw, a hand and an arm fall off, the coffin slips, the dead in it knock back. He keeps his vigil
// when you stop him (long enough for spiders to web him to his coffin), sleeps shut in it, lets the
// barrow heap over him when the sirens come, and his company is the barrow's own dead: his squire, a
// grave worm and the squire's small coffin. Every clip keeps the era's dark.
{
  const NAME = "Barrow Revenant";
  const GF = "#6af0c8", GF2 = "#d2fff2", GFD = "#24a088", GFX = "#145a50";
  const BONE = "#d8d0b8", BONED = "#8e8268", RUST = "#8a4a2a", DIRT = "#3e3426", DIRTD = "#2a2218", INK = "#0c0a10";
  const WINE = "#6a1c24", BRASS = "#8e7a40", BRASSL = "#c8b068", PAPER = "#c8bc9a", PAPERD = "#8a7c5a";

  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // Down on one knee, coffin and all, the chain arm bent at the elbow down to the dirt.
  const KNEEL = (hx, hy) => ({ sink: { above: 27, by: 4 }, drop: { chars: "AZTM", rows: [16, 28], cols: [12, 21] }, draw: [["arm", 13, 21, 15, 28, "revB"], ["arm", 15, 28, hx, hy, "revB"], ["hand", hx, hy, "revB"]] });
  // Turned to you ("front", crypt.js).
  const FR = { side: "front" };
  // The arm that grips the chain, lifted off it and drawn to a hand at (hx, hy); turned to you, the
  // arm that hangs at his other side.
  const ARM = (hx, hy) => ({ drop: { chars: "AZTM", rows: [16, 23], cols: [12, 21] }, draw: [["arm", 13, 17, hx, hy, "revB"], ["hand", hx, hy, "revB"]] });
  const ARMF = (hx, hy) => ({ drop: { chars: "ltxj", rows: [15, 21], cols: [7, 13] }, draw: [["arm", 10, 15, hx, hy, "revB"], ["hand", hx, hy, "revB"]] });
  // The hanging arm lifted with no hand on it: the hand has come off.
  const STUMP = (hx, hy) => ({ drop: { chars: "ltxj", rows: [15, 21], cols: [7, 13] }, draw: [["arm", 10, 15, hx, hy, "revB"]] });
  // A loose bone of his on its own: a hand (2 x 2), lying or flying.
  const bit = (x, y) => [["dots", "#e8e2cc", x, y], ["dots", "#b4aa8c", x + 1, y, x, y + 1], ["dots", "#5e5444", x + 1, y + 1]];
  // Every char of his body, to take him out of the frame when he is in his coffin.
  const ALL = Object.keys(WARRIORS.find((w) => w.name === NAME).regions).join("");
  // His coffin, W x H, stood on its foot: shut, or open with him lying in it (as tall as he stands),
  // its lid slid shut from the right by `lid` (0 open, 1 shut); `dim`, the cross and his eyes low as
  // he sleeps. `flat` lays it on its side, its head forward, for the swing.
  const FIG = [".....YYkUN.....", "...YYrUkNNX....", ".YUUUUNUUUUNX..", "..PPPPPPPPPPP..", ".hoPOkkOOkkPOP.", ".ooOOkeOOekOOP.", ".oOOOOkooOkOOpP",
    "..pOOPhoOPOOpP.", "...PPpPoOPpPP..", ".....QpoOpQ....", "ss....poOp..SSu", "sS....PabP...SS", "..zzEEmbBmEEzz.", "..zzEEEznEEEm..", "...kGGgzgGGkk..",
    ".zzEEEEznEEEEm.", "..kGgfFEfgGkk..", ".zzEEEEznEEEEm.", "...kkGGGGGkk...", "...nmEEzzEEm...", "...zzEEzzEEm...", "...sSsuSsuS.oO.", "..@%&S..u.S.oO.",
    "..@%&.......oO.", "..r%&.......oO.", "..R%&.......pP.", "..@%&.......oO.", "..@%&.......oO.", "..@%&.......oO.", "..@%&.......oO.", "..@%&.......oO.",
    ".pP.........oO.", "hoOP........hoO", ".O.p.......P.O."];
  const coffinRows = (W, H, lid, fig) => {
    const rows = [], top = Math.max(2, Math.round(H * 0.15)), cx = (W - 1) / 2;
    for (let y = 0; y < H; y++) {
      const w = y < top ? W * (0.55 + (0.45 * y) / top) : W * (1 - (0.2 * (y - top)) / (H - 1 - top));
      const a = Math.round(cx - w / 2 + 0.5), z = Math.round(cx + w / 2 - 0.5), cut = z + 1 - Math.round(lid * (z - a + 1));
      let r = "";
      for (let x = 0; x < W; x++) {
        if (x < a || x > z) { r += "."; continue; }
        let c = x === a ? "L" : x === a + 1 ? "w" : x === z ? "V" : x === z - 1 ? "v" : "W";
        if (y === 0) c = x === z ? "v" : "L";
        if (y === H - 1) c = x === a ? "v" : "V";
        const cr = Math.round(cx), cy = Math.round(top * 0.7);
        if (H > 14 && (x === a + 2 || x === z - 2) && y > top + 2 && y < H - 6) c = "y";
        if (y === top + 2 || y === H - 6) c = x === a ? "i" : x === z ? "J" : "I";
        if (x === cr && y >= 1 && y <= top + 1) c = y === cy ? "C" : "c";
        if (y === cy && Math.abs(x - cr) <= Math.max(1, Math.round(W / 8)) && x !== cr) c = Math.abs(x - cr) === Math.max(1, Math.round(W / 8)) ? "q" : "c";
        if (x > a + 1 && x < z - 1 && y > 0 && y < H - 1 && x < cut) { const p = fig?.[y - 1]?.[x - 2]; c = p && p !== "." ? p : "k"; }
        r += c;
      }
      rows.push(r);
    }
    return rows;
  };
  const turn = (rows) => Array.from({ length: rows[0].length }, (_, x) => rows.map((r) => r[x]).reverse().join(""));
  const WOOD = { L: "#7a6448", w: "#5a4632", W: "#46362a", v: "#33281e", V: "#241c14", y: "#140f0a", i: "#8c8a84", I: "#64625c", J: "#3e3c38", k: INK };
  const coffinPal = (dim) => ({ ...WOOD, c: dim ? GFX : GF, C: dim ? GFD : GF2, q: dim ? "#0e2a26" : GFD,
    Y: "#7a6650", U: "#5e4a36", N: "#46341f", X: "#2e2012", r: RUST, R: "#5a2e1a", h: "#e8e2cc", o: BONE, O: "#b4aa8c", p: BONED, P: "#5e5444", Q: "#34302a",
    a: "#6e5c48", b: "#3e3228", B: "#1e1814", e: dim ? GFX : GF, f: dim ? GFX : GF, F: dim ? GFD : GF2, g: dim ? "#0e2a26" : GFD, G: GFX,
    z: BONE, E: "#b4aa8c", m: BONED, n: "#5e5444", s: "#6c665a", S: "#4e493f", u: "#33302a", "@": "#8c8a84", "%": "#64625c", "&": "#3e3c38" });
  // The man-sized one, at x0 so that he lies in it where he stood.
  const coffinUp = (x0, lid, dim) => pix(x0, 0, coffinRows(19, 36, lid, FIG), coffinPal(dim));
  // The one on his back, swung: upright (8 x 20) or flat (20 x 8).
  const swung = (x, y, flat) => { const r = coffinRows(8, 20, 1); return pix(x, y, flat ? turn(r) : r, coffinPal(0)); };
  // His beak turned to you, dropped a px as the jaw opens.
  const JAWF = { chars: "poOPabB", rows: [11, 13], cols: [16, 19], dy: 1 };
  // The fire in him: lit, blazing, cold. Eye (e), ribs (f F g), the cross on the coffin (c C q).
  const LIT = { e: GF2, f: GF2, F: "#ffffff", g: GF }, BLAZE = { e: "#ffffff", f: "#ffffff", F: "#ffffff", g: GF2, G: GF, c: GF2, C: "#ffffff" };
  const COLD = { e: GFD, f: GFX, F: GFD, g: GFX, c: GFX, C: GFD, q: GFX };
  const CROSS = { c: GF2, C: "#ffffff", q: GF };
  const flakes = (...xy) => ["dots", RUST, ...xy];
  const dust = (...xy) => ["dots", DIRT, ...xy];
  // His lower jaw, dropped a px.
  const JAW = { chars: "pOP", rows: [15, 16], cols: [17, 22], dy: 1 };
  // His feet, for steps and jigs.
  const BACK = { rows: [29, 35], cols: [7, 11] }, FRONT = { rows: [28, 35], cols: [12, 17] };
  const spurt = (x, h, c = GF) => ["dots", c, ...Array.from({ length: h }, (_, i) => [x + (i % 2), 34 - i]).flat()];

  // Attack: the grave-slam. He hauls the coffin off his back by its chain, swings it up over his skull
  // and brings it down on its foot before him; the earth cracks and ghost-fire spurts up along the crack.
  const OFF = { drop: { chars: "LwWvVyiIJcCq", rows: [0, 35], cols: [0, 29] } };
  const chain = (x0, y0, x1, y1) => ["trail", x0, y0, x1, y1, "#8c8a84"];
  ACTIONS[NAME] = [
    P(ARM(15, 13), { gear: [1, -2], head: [0, -1], recolor: LIT, ms: 200 }),
    P(ARM(14, 8), { gear: [2, -5], head: [-1, -1], recolor: LIT, vfx: [dust(0, 35, 4, 35)], ms: 140 }),
    P(OFF, ARM(13, 5), { head: [-1, -1], recolor: BLAZE, glow: 1, vfx: [...swung(-2, -6, true), chain(13, 5, 16, 1)], ms: 140 }),
    P(OFF, ARM(19, 6), { head: [1, -1], recolor: BLAZE, glow: 1, vfx: [...swung(22, -6), chain(19, 6, 25, -4), ["arc", 14, 12, 14, -150, -40, GFD, 1]], ms: 80 }),
    P(OFF, ARM(21, 15), { lean: 1, dy: 1, recolor: BLAZE, vfx: [...swung(24, 15), chain(21, 15, 26, 16), ["burst", 28, 35, 3, GF], dust(22, 35, 33, 35, 23, 34, 32, 34)], ms: 130 }),
    P(OFF, ARM(21, 15), { lean: 1, dy: 1, recolor: { ...LIT, ...CROSS }, vfx: [...swung(24, 15), chain(21, 15, 26, 16), ["trail", 32, 35, 40, 35, GF], spurt(34, 3), spurt(38, 2, GFD)], ms: 110 }),
    P(OFF, ARM(21, 15), { lean: 1, recolor: LIT, vfx: [...swung(24, 15), chain(21, 15, 26, 16), ["trail", 32, 35, 48, 35, GFD], spurt(36, 5, GFD), spurt(41, 6), spurt(46, 4, GF2)], ms: 120 }),
    P(OFF, ARM(20, 16), { recolor: LIT, vfx: [...swung(24, 15), chain(20, 16, 26, 16), ["trail", 36, 35, 52, 35, GFX], spurt(44, 5, GFD), spurt(50, 3, GF2), ["burst", 52, 31, 3, GF]], ms: 140 }),
    P(OFF, ARM(19, 16), { vfx: [...swung(24, 15), chain(19, 16, 26, 16), ["dots", GFX, 44, 33, 50, 31], dust(40, 35, 48, 35)], ms: 220 }),
    P(ARM(16, 12), { gear: [2, -4], head: [0, -1], vfx: [dust(24, 35, 31, 35)], ms: 160 }),
    { gear: [0, -1], ms: 140 }, { vfx: [dust(0, 35, 4, 35)], ms: 300 },
  ];

  // Running: a shambling trot, the bones clattering, the coffin dragging dust behind him.
  RUN[NAME] = { back: BACK, front: FRONT, top: 24, dust: [0, 6] };

  // Done: laid to rest. He sets the coffin's foot down hard, raps three times on its lid with his
  // knuckles, and the cross answers from inside, lighting up.
  DONE[NAME] = [
    { gear: [0, -1], recolor: LIT, ms: 160 },
    { gear: [0, 1], dy: 1, vfx: [["burst", 2, 35, 2, GFD], dust(0, 35, 5, 34)], ms: 140 },
    P(ARM(9, 20), { head: [-1, 1], ms: 140 }), P(ARM(8, 21), { head: [-1, 1], fx: [["spark", 7, 20, GF]], ms: 110 }),
    P(ARM(9, 20), { head: [-1, 1], ms: 110 }), P(ARM(8, 21), { head: [-1, 1], fx: [["spark", 7, 21, GF]], ms: 110 }),
    P(ARM(9, 20), { head: [-1, 1], ms: 110 }), P(ARM(8, 21), { head: [-1, 1], fx: [["spark", 7, 22, GF2]], ms: 110 }),
    { head: [-1, 1], recolor: CROSS, glow: 1, vfx: [["ring", 5, 23, 4, 4, GFD, true]], lamp: { x: 5, y: 23, r: 9, c: GF }, ms: 320 },
    { recolor: { c: GF, C: GF2 }, ms: 260 }, { blink: 1, ms: 120 }, { ms: 400 },
  ];

  // Approval, turned to you: the fire between his ribs blazes up and climbs out of his chest as a "!".
  const BANG = (y, c) => ["dots", c, 17, y, 18, y, 17, y + 1, 18, y + 1, 17, y + 2, 18, y + 2, 17, y + 3, 18, y + 3, 17, y + 5, 18, y + 5, 17, y + 6, 18, y + 6];
  APPROVAL[NAME] = [
    { ...FR, head: [0, -1], recolor: BLAZE, glow: 1, vfx: [["dots", GF2, 17, 17, 18, 16]], ms: 110 },
    { ...FR, head: [0, -1], recolor: BLAZE, glow: 1, vfx: [BANG(-8, GF), ["trail", 17, 16, 17, 1, GFD]], lamp: { x: 17, y: -4, r: 8, c: GF }, ms: 280 },
    { ...FR, head: [1, -1], recolor: LIT, glow: 1, vfx: [BANG(-8, GF2)], lamp: { x: 14, y: -4, r: 8, c: GF }, ms: 280 },
    { ...FR, head: [1, -1], recolor: BLAZE, glow: 1, vfx: [BANG(-8, GF)], lamp: { x: 14, y: -4, r: 8, c: GF }, ms: 280 },
    { ...FR, head: [1, -1], blink: 1, vfx: [BANG(-8, GFD)], ms: 140 },
  ];

  // Search: he shades the socket with his bone hand and turns the skull slowly across the field until
  // something far off glints back.
  SEARCH[NAME] = [
    P(ARM(20, 10), { head: [0, 0], recolor: LIT, ms: 300 }),
    P(ARM(21, 10), { head: [1, 0], recolor: LIT, ms: 300 }),
    P(ARM(21, 10), { head: [2, 0], recolor: LIT, ms: 300 }),
    P(ARM(21, 10), { head: [2, 0], blink: 1, ms: 120 }),
    P(ARM(21, 10), { head: [2, -1], recolor: BLAZE, glow: 1, fx: [["spark", 31, 4, GF2], ["bang", 16, -8, GF]], ms: 380 }),
    { ms: 260 },
  ];

  // Fail: his skull falls off. It drops off the neck, bounces at his feet and rolls aside, the fire
  // gone out of it; ghost-fire smokes from the empty neck.
  FAIL[NAME] = [
    { head: [0, 2], recolor: COLD, ms: 160 },
    { head: [1, 10], recolor: COLD, vfx: [["puff", 13, 14, 1]], ms: 110 },
    { head: [2, 18], recolor: COLD, vfx: [["puff", 13, 13, 1], ["dots", GFD, 13, 13, 12, 12]], ms: 110 },
    { head: [5, 19], recolor: { ...COLD, e: GFX }, vfx: [["dots", GFD, 13, 12, 12, 10], ["dots", GFX, 13, 9]], ms: 140 },
    { head: [7, 19], recolor: { ...COLD, e: GFX }, vfx: [["dots", GFX, 13, 11, 12, 8]], fx: [["dizzy", 27, 22, GFD]], ms: 900 },
    { head: [7, 19], recolor: { ...COLD, e: INK }, vfx: [["dots", GFX, 13, 10]], ms: 700 },
  ];

  // Hello, turned to you: he wakes shut in his coffin, slides the lid open and steps out of it. Then
  // the hanging arm lifts stiffly, joint by joint, and waves, and the wave
  // shakes the hand clean off. It drops at his feet; he looks down at it, stoops, and twists it back on.
  HELLO[NAME] = [
    { drop: ALL, vfx: coffinUp(8, 1, 1), ms: 300 },
    { drop: ALL, vfx: [...coffinUp(8, 1), ["dots", INK, 23, 14, 23, 15, 23, 16]], fx: [["spark", 25, 13, GF]], ms: 220 },
    { drop: ALL, vfx: coffinUp(8, 0.6), ms: 160 },
    { drop: ALL, vfx: coffinUp(8, 0.2), ms: 160 },
    { drop: ALL, vfx: [...coffinUp(8, 0)], ms: 260 },
    { ...FR, gear: [4, 0], recolor: { W: INK, y: INK, c: INK, C: INK, q: INK }, vfx: [dust(14, 35, 24, 35)], ms: 220 },
    P(FR, ARMF(7, 12), { vfx: [dust(4, 35, 14, 35)], ms: 140 }),
    P(FR, ARMF(6, 8), { head: [1, 0], recolor: LIT, ms: 160 }),
    P(FR, ARMF(4, 6), { head: [1, 0], recolor: LIT, moves: [JAWF], ms: 160 }),
    P(FR, ARMF(6, 7), { head: [1, 0], recolor: LIT, ms: 160 }),
    P(FR, STUMP(4, 6), { head: [1, 0], vfx: bit(1, 3), ms: 120 }),
    P(FR, STUMP(5, 7), { head: [0, 0], vfx: bit(0, 12), ms: 100 }),
    P(FR, STUMP(5, 7), { head: [0, 1], vfx: [...bit(1, 23), ["dots", BONED, 2, 21]], ms: 100 }),
    P(FR, STUMP(6, 9), { head: [-1, 2], vfx: [...bit(2, 33), dust(1, 35, 4, 35)], fx: [["ask", 12, -5, GFD]], ms: 560 }),
    P(FR, STUMP(3, 32), { head: [-1, 3], dy: 2, band: 1, vfx: bit(2, 33), ms: 280 }),
    P(FR, ARMF(6, 14), { head: [0, 1], recolor: LIT, fx: [["spark", 7, 14, GF2]], ms: 220 }),
    { ...FR, blink: 1, ms: 140 }, { ...FR, ms: 400 },
  ];

  // Small props of his: the orders he died carrying, a goblet, a moth, a crow, a spyglass, and his squire (bones like his, a lantern of ghost-fire);
  // `hide` keeps the squire's lower rows in his master's coffin.
  const orders = (k) => pix(18, 17, ["pppppp", "plllpp", "pllllp", "plll" + (k ? "p" : "l") + "p", "ppppwp", "pppwwp"], { p: PAPER, l: PAPERD, w: WINE });
  const goblet = (x, y) => pix(x, y, ["bbb", ".b.", ".b.", "bbb"], { b: BRASS });
  const moth = (x, y, up) => pix(x, y, up ? ["m.m", "mmm", ".m."] : [".m.", "mmm", "m.m"], { m: "#c8c0a8" });
  const crow = (x, y, up) => pix(x, y, up ? ["k...k", ".kkkb", "..kk."] : [".....", "kkkkb", "..kk."], { k: "#3a3846", b: "#6a6878" });
  const squire = (x, f, hide = 0) => pix(x, 21 + (f % 2 ? -1 : 0), [
    "...hoo......", "..hoOOo.....", "..oOkeOoo...", "...oOOOOab..", "....pP..bB..", "....oo......", "..hokooh....", "..ok.G.koo..",
    "..hokooh.lJl", "...okfko.lfl", "....oo...lll", f % 2 ? "....o.o....." : "...o...o....", f % 2 ? "...o..o....." : "..o.....o...", f % 2 ? "..oo.oo....." : ".oo.....oo..",
  ].slice(0, 14 - hide), { h: "#e8e2cc", o: BONE, O: "#b4aa8c", p: BONED, P: "#5e5444", k: INK, e: GF, f: GF, G: GFD, a: "#6e5c48", b: "#3e3228", B: "#1e1814", l: "#64625c", J: "#8c8a84" });
  const glass = ["dots", BRASS, 22, 11, 23, 11, 24, 10, 25, 10, 26, 10];

  UNIQUE[NAME] = {
    // Thinking: he scratches the helm with a bone finger, and rust snows down off it.
    think: { loop: true, frames: [
      P(ARM(16, 7), { head: [0, 0], ms: 200 }),
      P(ARM(17, 6), { vfx: [flakes(15, 9)], ms: 160 }),
      P(ARM(16, 7), { head: [-1, 0], vfx: [flakes(14, 11, 17, 9)], ms: 160 }),
      P(ARM(17, 6), { head: [-1, 0], vfx: [flakes(14, 14, 16, 12, 18, 10)], ms: 160 }),
      P(ARM(16, 7), { head: [0, 1], blink: 1, vfx: [flakes(14, 19, 16, 16)], ms: 200 }),
      { head: [0, 1], vfx: [flakes(13, 34, 16, 35)], ms: 400 },
    ] },
    // Reading: the orders he died carrying, still sealed in wax; he reads them again.
    read: { loop: true, frames: [
      P(ARM(19, 21), { head: [0, 2], vfx: orders(0), ms: 600 }),
      P(ARM(19, 21), { head: [0, 3], vfx: orders(1), ms: 600 }),
      P(ARM(19, 21), { head: [0, 2], blink: 1, vfx: orders(0), ms: 140 }),
    ] },
    // Asking, turned to you: the skull lolls over on the neck, nearly sideways, a "?" of fire over it.
    question: { loop: true, frames: [
      { ...FR, head: [1, 1], fx: [["ask", 20, -4, GFD]], ms: 200 },
      { ...FR, head: [2, 2], recolor: LIT, fx: [["ask", 20, -4, GF]], ms: 420 },
      { ...FR, head: [2, 3], recolor: LIT, fx: [["ask", 20, -4, GF]], ms: 300 },
      { ...FR, head: [2, 2], blink: 1, fx: [["ask", 20, -4, GFD]], ms: 140 },
    ] },
    // Listening: the skull turns to the sound, and the fire in his ribs jumps at each ring.
    listen: { loop: true, frames: [
      { head: [1, 0], recolor: { f: GF }, vfx: [["arc", 36, 10, 5, 150, 210, GFD, 1]], ms: 220 },
      { head: [2, 0], recolor: { f: GFX }, vfx: [["arc", 36, 10, 5, 150, 210, GFD, 1], ["arc", 36, 10, 2, 155, 205, GF, 1]], ms: 220 },
      { head: [2, 0], recolor: { f: GF2, F: "#ffffff" }, glow: 1, ms: 220 },
      { head: [2, 0], recolor: { f: GFX }, ms: 360 },
      { head: [2, 0], blink: 1, ms: 120 },
    ] },
    // Speaking, turned to you: the jaw clacks and the words come out as puffs of ghost-fire.
    speak: { loop: true, frames: [
      { ...FR, recolor: LIT, moves: [JAWF], fx: [["talk", 21, -5, GF]], vfx: [["dots", GF, 17, 15]], ms: 150 },
      { ...FR, recolor: COLD, fx: [["talk", 21, -5, GFD]], ms: 130 },
      { ...FR, recolor: LIT, moves: [JAWF], fx: [["talk", 21, -5, GF]], vfx: [["puff", 18, 16, 1]], ms: 150 },
      { ...FR, blink: 1, ms: 110 }, { ...FR, ms: 300 },
    ] },
    // Swallowing: he drinks from a goblet, and the wine runs straight down through his ribs and
    // puddles at his feet.
    swallow: { loop: false, frames: [
      P(ARM(22, 15), { head: [0, -1], vfx: goblet(22, 12), ms: 260 }),
      P(ARM(22, 15), { head: [0, -2], vfx: [...goblet(22, 11), ["dots", WINE, 16, 18, 15, 19]], ms: 200 }),
      P(ARM(22, 15), { head: [0, -1], vfx: [...goblet(22, 12), ["dots", WINE, 15, 21, 15, 23, 14, 25]], ms: 180 }),
      { head: [0, 1], vfx: [["dots", WINE, 14, 28, 14, 31, 13, 33]], ms: 180 },
      { head: [0, 2], vfx: [["dots", WINE, 11, 35, 12, 35, 13, 35, 14, 35]], ms: 300 },
      { head: [0, 2], blink: 1, vfx: [["dots", WINE, 10, 35, 11, 35, 12, 35, 13, 35, 14, 35, 15, 35]], fx: [["drop", 24, 2, GFD]], ms: 400 },
      { ms: 300 },
    ] },
    // Preening: he reaches back and wipes the grave dirt off his coffin's lid; it comes off in puffs
    // and the cross shows clean.
    preen: { loop: false, frames: [
      P(ARM(10, 18), { head: [-1, 1], ms: 200 }),
      P(ARM(9, 21), { head: [-1, 1], vfx: [["puff", 7, 20, 1]], ms: 160 }),
      P(ARM(10, 18), { head: [-1, 1], vfx: [["puff", 8, 17, 1], dust(4, 26)], ms: 160 }),
      P(ARM(8, 23), { head: [-1, 2], vfx: [["puff", 6, 23, 1], dust(3, 30, 5, 33)], ms: 160 }),
      { head: [-1, 1], recolor: CROSS, glow: 1, fx: [["spark", 5, 21, GF2]], ms: 260 },
      { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Startled: his skull jumps clean off his neck, the coffin jolts, and the skull lands back crooked.
    startle: { loop: false, frames: [
      { head: [0, -5], gear: [0, -2], recolor: BLAZE, glow: 1, vfx: [["dots", GF, 13, 14, 14, 13, 12, 12]], fx: [["bang", 26, -8, GF]], ms: 120 },
      { head: [0, -3], gear: [0, -1], recolor: BLAZE, glow: 1, fx: [["bang", 26, -8, GF]], ms: 120 },
      { head: [1, 0], recolor: LIT, vfx: [dust(0, 35, 3, 34)], fx: [["bang", 26, -8, GF]], ms: 300 },
      { head: [1, 1], blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Basking: no sun in the barrow; he stands so still a crow comes down and settles on his coffin.
    sun: { loop: true, frames: [
      { recolor: COLD, vfx: crow(26, -2, true), ms: 260 },
      { recolor: COLD, vfx: crow(18, -1, false), ms: 260 },
      { recolor: COLD, vfx: crow(10, 2, true), ms: 260 },
      { recolor: COLD, vfx: crow(6, 6, false), ms: 900 },
      { recolor: COLD, blink: 1, vfx: crow(6, 6, false), ms: 200 },
      { recolor: COLD, vfx: pix(6, 6, [".....", "kkkk.", "..kkb"], { k: "#3a3846", b: "#6a6878" }), ms: 600 },
    ] },
    // Threatening: he heaves the coffin up over his skull by its chain, the cross and his ribs blaze,
    // fire pours from the socket and his bones rattle.
    threat: { loop: true, frames: [
      P(ARM(15, 8), { gear: [3, -5], recolor: BLAZE, glow: 1, vfx: [["dots", GF, 21, 11, 23, 12, 25, 12], ["dots", GF2, 20, 11]], ms: 360 }),
      P(ARM(15, 8), { gear: [3, -5], dx: 1, recolor: BLAZE, glow: 1, vfx: [["dots", GF, 22, 11, 24, 12, 26, 13], ["dots", GFD, 27, 13]], fx: [["vein", 24, -3, GF]], ms: 90 }),
      P(ARM(15, 8), { gear: [3, -5], dx: -1, recolor: BLAZE, glow: 1, vfx: [["dots", GF, 22, 11, 24, 12, 26, 13], ["dots", GFD, 27, 13]], fx: [["vein", 24, -3, GF]], ms: 90 }),
      P(ARM(15, 8), { gear: [3, -5], recolor: LIT, glow: 1, vfx: [["dots", GFD, 21, 11, 24, 12]], ms: 320 }),
    ] },
    // Gaping: his jaw drops, and drops off altogether: it falls to his feet, a moth flutters out of
    // the empty mouth, and he picks the jaw up and clicks it back on.
    gape: { loop: true, frames: [
      { head: [0, -1], ms: 300 },
      { head: [0, -1], moves: [JAW], ms: 240 },
      { head: [0, -1], moves: [{ ...JAW, dy: 7 }], vfx: moth(20, 13, true), ms: 100 },
      { head: [0, -1], moves: [{ ...JAW, dy: 13 }], vfx: moth(23, 10, false), ms: 100 },
      { head: [0, -1], moves: [{ ...JAW, dx: 1, dy: 19 }], vfx: [...moth(26, 6, true), dust(17, 35, 24, 35)], ms: 260 },
      { head: [0, 1], moves: [{ ...JAW, dx: 1, dy: 19 }], vfx: moth(29, 2, false), fx: [["ask", 22, -4, GFD]], ms: 600 },
      P(ARM(19, 32), { head: [0, 2], dy: 1, band: 1, moves: [{ ...JAW, dx: 1, dy: 19 }], ms: 260 }),
      P(ARM(20, 17), { moves: [{ ...JAW, dy: 2 }], ms: 200 }),
      P(ARM(20, 17), { recolor: LIT, fx: [["spark", 21, 16, GF2]], ms: 160 }),
      { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Taking off: the fire in his ribs roars and lifts him, coffin and all, his talons hanging; at the
    // top he burns into the cape vulture (transform.js).
    fly: { loop: true, frames: [
      { recolor: { f: GF2 }, vfx: [["dots", GF, 9, 35, 16, 35]], ms: 180 },
      { dy: -1, recolor: { f: "#ffffff", F: "#ffffff", e: GF2 }, glow: 1, vfx: [["dots", GF, 9, 36, 16, 36], ["dots", GFD, 10, 37, 15, 37]], ms: 140 },
      { dy: -3, recolor: { f: "#ffffff", F: "#ffffff", e: GF2 }, glow: 1, vfx: [["dots", GF, 9, 38, 16, 38, 12, 39], ["dots", GFD, 10, 40, 15, 40]], ms: 140 },
      { dy: -5, recolor: { f: "#ffffff", F: "#ffffff", e: GF2 }, glow: 1, vfx: [["dots", GF, 10, 40, 15, 40], ["dots", GFX, 12, 42]], ms: 160 },
      { dy: -6, recolor: { f: GF2 }, glow: 1, vfx: [["dots", GFD, 11, 41, 14, 42]], ms: 180 },
    ] },
    // Editing: he cuts a name into his coffin's lid with a bone finger; the scratches glow and set.
    edit: { loop: true, frames: [
      P(ARM(9, 24), { head: [-1, 1], vfx: [["dots", GF, 6, 25]], ms: 160 }),
      P(ARM(8, 25), { head: [-1, 1], vfx: [["dots", GF, 6, 25, 5, 26]], fx: [["spark", 7, 24, GF2]], ms: 140 }),
      P(ARM(8, 26), { head: [-1, 1], vfx: [["dots", GF, 6, 25, 5, 26, 5, 27]], fx: [["spark", 6, 26, GF2]], ms: 140 }),
      P(ARM(9, 24), { head: [-1, 1], vfx: [["dots", GFD, 6, 25, 5, 26, 5, 27]], ms: 260 }),
    ] },
    // Planning: he kneels low under the coffin and draws the road in the dirt with a finger bone: a line, an arrow, and
    // the mark where it ends, which lights.
    plan: { loop: true, frames: [
      P(KNEEL(20, 31), { head: [1, 0], ms: 240 }),
      P(KNEEL(21, 34), { head: [1, 1], vfx: [dust(20, 35, 21, 35)], ms: 200 }),
      P(KNEEL(25, 34), { head: [1, 1], vfx: [dust(20, 35, 21, 35, 22, 35, 23, 35, 24, 35, 25, 34)], ms: 200 }),
      P(KNEEL(24, 32), { head: [1, 1], recolor: LIT, vfx: [dust(20, 35, 21, 35, 22, 35, 23, 35, 24, 35, 25, 34), ["dots", GF, 26, 34, 26, 35, 25, 33]], ms: 420 }),
      P(KNEEL(24, 32), { head: [1, 1], blink: 1, vfx: [dust(20, 35, 21, 35, 22, 35, 23, 35, 24, 35, 25, 34), ["dots", GFD, 26, 34, 26, 35, 25, 33]], ms: 140 }),
    ] },
    // A helper: he knocks on his coffin, the cross answers, and his squire, bones like his, climbs out
    // from behind it with his lantern of ghost-fire and runs off on the errand.
    subagent: { loop: true, frames: [
      P(ARM(9, 20), { head: [-1, 0], fx: [["spark", 7, 20, GF]], ms: 200 }),
      P(ARM(9, 20), { head: [-1, 0], recolor: CROSS, glow: 1, fx: [["spark", 4, 22, GF2]], ms: 200 }),
      { head: [-1, 0], recolor: CROSS, vfx: squire(-4, 0, 6), ms: 200 },
      { head: [0, 1], vfx: squire(2, 1), ms: 140 },
      { head: [1, 1], vfx: squire(10, 2), ms: 140 },
      { head: [1, 1], vfx: squire(18, 3), ms: 140 },
      { head: [1, 0], vfx: squire(26, 0), ms: 140 },
      { head: [1, 0], vfx: [["dots", GFD, 34, 29], ["dots", GFX, 35, 31]], ms: 200 },
      { blink: 1, ms: 300 },
    ] },
    // The web: an old brass spyglass to the socket, swung slowly along the horizon, until something
    // far away catches the light.
    web: { loop: true, frames: [
      P(ARM(21, 12), { vfx: [glass], ms: 300 }),
      P(ARM(21, 12), { head: [0, -1], vfx: [glass, ["dots", BRASSL, 26, 9]], ms: 300 }),
      P(ARM(21, 12), { head: [0, -1], vfx: [glass], ms: 300 }),
      P(ARM(21, 12), { head: [0, -1], recolor: BLAZE, glow: 1, vfx: [glass, ["dots", BRASSL, 26, 9]], fx: [["spark", 31, 2, GF2]], ms: 380 }),
      P(ARM(21, 12), { blink: 1, vfx: [glass], ms: 140 }),
      { ms: 260 },
    ] },
  };

  // The clips the island gained last, his own as well.
  const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff", MOSS = "#3e4a2e", WEB = "#b8c0bc";
  // His company, the barrow's own dead: his squire, bones like his, with a lantern of ghost-fire; a
  // grave worm out of the dirt; and the squire's small coffin, hopping after them on its foot, something
  // inside knocking on the lid.
  const worm = (x, f) => { const h = [3, 5, 7, 5, 3, 5, 7, 4][f % 8], rows = Array.from({ length: h }, (_, y) => (y === 0 ? ".wwk." : y === 1 ? ".wWw." : y % 2 ? ".WwW." : ".wWw."));
    return pix(x, 35 - h, [...rows, "dDdDd"], { w: "#c8bca0", W: "#8e8268", k: INK, d: DIRT, D: DIRTD }); };
  const box = (x, f) => { const up = [0, 2, 3, 2, 0, 0, 0, 0][f % 8]; return [...pix(x, 26 - up, [
    ".LwV.", "LwWvV", "LwcvV", "LcCcV", "LwcvV", "LwWvV", "LwWvV", ".LwV.", "..V..",
  ], { L: "#7a6448", w: "#5a4632", W: "#46362a", v: "#33281e", V: "#241c14", c: GFD, C: GF }), ...(f % 8 === 5 ? [["dots", BONED, x + 5, 28, x + 6, 27]] : []), ...(up === 0 && f % 8 === 0 ? [dust(x, 35, x + 4, 35)] : [])]; };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => ({
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0, recolor: f === 6 ? LIT : {}, glow: f === 6 ? 1 : 0,
    vfx: [...squire(30, f), ...(n >= 2 ? worm(44, f) : []), ...(n === 3 ? box(51 - (f < 4 ? f : 0), f) : [])],
    ms: 260 })) });
  // A web the barrow's spiders spin between his coffin and his ribs while he waits, `k` threads done,
  // and the spider letting itself down from the coffin's head.
  const web = (k) => {
    const lines = [["trail", 9, 14, 12, 19, WEB], ["trail", 9, 16, 12, 22, WEB], ["trail", 9, 19, 12, 24, WEB], ["trail", 8, 22, 11, 25, WEB], ["trail", 10, 15, 10, 23, WEB]];
    const y = 10 + k * 2;
    return [...lines.slice(0, k), ["trail", 8, 9, 8, y - 1, WEB], ...pix(7, y, ["k.k", ".k.", "k.k"], { k: INK })];
  };
  // A barrow mound heaped up round him to `h` rows, dead grass on its crown.
  const mound = (h) => pix(0, 36 - h, Array.from({ length: h }, (_, y) => { const w = Math.min(28, 12 + y * 3), x0 = Math.max(0, 14 - (w >> 1)); return ".".repeat(x0) + (y === 0 ? "g" : "d").repeat(w); }), { g: MOSS, d: DIRT });
  const sirens = (k) => [["dots", k % 2 ? SIREN : COP, 0, -6, 1, -6, 0, -5, 1, -5], ["dots", k % 2 ? COP : SIREN, 28, -7, 29, -7, 28, -6, 29, -6]];

  Object.assign(UNIQUE[NAME], {
    // Dancing: a rattling jig under the coffin. His feet kick in turn, the coffin bounces a beat
    // behind him, the skull bobs, the bones knock and the cross flares on the beat.
    dance: { loop: true, frames: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({
      dx: k < 4 ? 1 : -1, dy: k % 2 ? -1 : 0, gear: [0, k % 2 ? 0 : -1], head: [0, k % 2 ? 1 : -1], legs: [{ ...(k % 4 < 2 ? BACK : FRONT), dy: -2 }],
      recolor: k % 2 ? { ...LIT, ...CROSS } : {}, glow: k % 2, vfx: [["dots", BONED, k % 2 ? 22 : 18, 24, k % 2 ? 24 : 20, 21]], ms: 180,
    })) },
    // Context nearly full, turned to you: the coffin is heavier than what carries it. He sinks under it
    // beat by beat, his knees going, the skull sagging onto his ribs, dust and rust coming off him,
    // until the arm on the chain comes off at the shoulder and drops in the dirt.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => ({ ...FR, head: [0, n], ...(n === 3 ? { drop: { chars: "AZTM", rows: [14, 20], cols: [18, 26] } } : {}), dy: n > 1 ? 1 : 0, gear: [0, n > 2 ? 1 : 0], band: n > 1 ? 1 : 0, recolor: n % 2 ? LIT : COLD,
      vfx: [flakes(...[[10, 17], [25, 18], [9, 25], [23, 27], [7, 30], [25, 32], [11, 34], [22, 35]].slice(0, 2 + n * 2).flat()), dust(25, 35, 27, 34),
        ...(n === 3 ? [["dots", BONE, 21, 35, 22, 35, 23, 35, 24, 34], ["dots", BONED, 25, 34, 25, 35]] : [])],
      fx: n === 3 ? [["drop", 20, 3, GF]] : [], ms: n === 3 ? 520 : 380 })) },
    // A tool failed and the job goes on: his knee gives, the coffin slides down his back and a rib
    // springs out of his chest; he heaves the coffin up again and pushes the rib back in with a click.
    stumble: { loop: false, frames: [
      { lean: 1, dy: 1, head: [1, 1], gear: [-1, 2], recolor: BLAZE, vfx: [["dots", BONE, 19, 20, 20, 19]], fx: [["bang", 17, -6, GF]], ms: 130 },
      { lean: 1, dy: 1, head: [1, 2], gear: [-2, 3], recolor: LIT, vfx: [["dots", BONE, 22, 16, 23, 15, 24, 15], dust(0, 35, 5, 35)], ms: 180 },
      P(ARM(22, 16), { dy: 1, head: [1, 1], gear: [-1, 1], recolor: LIT, vfx: [["dots", BONE, 23, 15, 24, 15]], ms: 220 }),
      P(ARM(19, 19), { head: [0, 1], recolor: LIT, ms: 200 }),
      P(ARM(17, 20), { recolor: BLAZE, glow: 1, fx: [["spark", 18, 20, GF2]], ms: 160 }),
      { blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Before he sleeps: his jaw drops in a long yawn, ghost-fire breath comes out of it; then he
    // stands his coffin up, lies down in it and slides the lid shut over himself.
    yawn: { loop: false, frames: [
      { recolor: LIT, ms: 340 },
      { head: [0, -1], moves: [JAW], blink: 1, recolor: LIT, vfx: [["puff", 22, 16, 1], ["dots", GFD, 24, 14]], ms: 520 },
      { head: [0, -1], moves: [JAW], blink: 1, recolor: COLD, vfx: [["puff", 24, 13, 2]], ms: 460 },
      { ...FR, gear: [0, 1], head: [0, 1], recolor: COLD, vfx: [dust(4, 35, 14, 35)], ms: 300 },
      { ...FR, gear: [4, 0], head: [0, 1], recolor: { ...COLD, W: INK, y: INK, c: INK, C: INK, q: INK }, ms: 260 },
      { drop: ALL, vfx: [...coffinUp(8, 0), dust(8, 35, 26, 35)], ms: 500 },
      { drop: ALL, blink: 1, vfx: [...coffinUp(8, 0.35)], ms: 180 },
      { drop: ALL, vfx: [...coffinUp(8, 0.7)], ms: 180 },
      { drop: ALL, vfx: [...coffinUp(8, 1), ["puff", 26, 20, 1], dust(7, 35, 27, 35)], ms: 260 },
      { drop: ALL, vfx: coffinUp(8, 1, 1), ms: 400 },
    ] },
    // The user stopped him, turned to you: he lets the coffin down onto its foot, lets the chain go
    // slack, and stands his vigil, the skull bowed and the fire in him gone low.
    stopped: { loop: false, frames: [
      { ...FR, recolor: BLAZE, glow: 1, ms: 160 },
      { ...FR, gear: [0, 1], dy: 1, recolor: LIT, vfx: [["burst", 9, 35, 2, GFD], dust(4, 35, 14, 35, 6, 34)], ms: 220 },
      { ...FR, gear: [0, 1], head: [0, 1], recolor: COLD, ms: 700 },
      { ...FR, gear: [0, 1], head: [0, 1], recolor: COLD, blink: 1, ms: 160 },
      { ...FR, gear: [0, 1], head: [0, 1], recolor: COLD, ms: 700 },
    ] },
    // Out of turns until the plan resets: he keeps his vigil so long the barrow's spiders web him to
    // his own coffin.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ head: [0, 1], blink: k === 4 ? 1 : 0, recolor: k % 3 === 0 ? LIT : COLD,
      vfx: web(k), fx: k === 2 ? [["zs", 22, 2, GFD]] : [], ms: 440 })) },
    // The checks passed, turned to you: his ribs blaze, his skull leaps clean off the neck and lands
    // back on it, and ghost-fire climbs out of the coffin's cross as the dead inside knock their joy.
    celebrate: { loop: false, frames: [0, 1, 2, 3, 4].map((k) => ({ ...FR, dy: k % 2 ? -1 : 0, gear: [0, k % 2 ? -1 : 0], head: [0, [-1, -4, -6, -3, 0][k]],
      recolor: BLAZE, glow: 1,
      vfx: [["burst", 8, 5 - k, 2 + (k % 3), k % 2 ? GF : GF2], ["dots", GF2, 6 + k, 1 - k, 11 - k, -2 - k], ["dots", GFD, 5 + (k % 2), 30, 4, 28 - k]],
      fx: k === 2 ? [["bang", 22, -8, GF]] : [], ms: 210 })).concat([{ ...FR, ms: 400 }]) },
    // The checks failed: sirens. He lies low the way he knows best: the barrow heaps itself back over
    // him to his ribs, the eye goes dark, only an old grave with a coffin's head sticking out.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ head: [0, 1], blink: 1, dy: 2, recolor: { ...COLD, e: INK, f: INK, F: GFX },
      vfx: [...mound(k === 0 ? 15 : 17), ...sirens(k)], fx: k ? [] : [["bang", 18, -6, SIREN]], ms: 200 })) },
    // An answer about to run out of time: his eye and ribs go amber, his bones rattle and he stamps
    // the ground, fast, the coffin jumping on his back.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ dx: k % 2 ? 1 : 0, gear: [0, k % 2 ? -1 : 0], legs: k % 2 ? [{ ...FRONT, dy: -1 }] : [],
      recolor: { e: AMBER, f: k % 2 ? AMBER : GFD, F: AMBER }, glow: k % 2,
      vfx: k % 2 ? [] : [dust(13, 35, 16, 35)], fx: k < 2 ? [["bang", 18, -6, AMBER]] : [["drop", 25, 8, GF]], ms: 140 })) },
    // His company: the squire, then the worm, then the squire's coffin.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  });
  // Sleep: shut in his coffin, stood on its foot. The cross breathes dim and bright with him, the "z"
  // comes out under the lid, the lid lifts a crack on a snore, and a moth settles on the coffin's head.
  const crack = (y) => [["dots", INK, 23, y, 23, y + 1, 23, y + 2], ["dots", GFD, 24, y + 1]];
  SLEEP[NAME] = [
    { drop: ALL, vfx: [...coffinUp(8, 1, 1)], fx: [["zs", 25, 3, GFD]], ms: 1300 },
    { drop: ALL, vfx: [...coffinUp(8, 1), ...crack(14), ...moth(24, -2, true)], fx: [["zs", 25, 3, GFD], ["z", 28, -2, GF]], ms: 900 },
    { drop: ALL, vfx: [...coffinUp(8, 1, 1), ...moth(20, -1, false)], ms: 900 },
    { drop: ALL, vfx: [...coffinUp(8, 1), ...crack(14), ...moth(16, -1, false)], fx: [["z", 28, -2, GF]], ms: 1300 },
    { drop: ALL, vfx: [...coffinUp(8, 1, 1), ...moth(16, -1, true)], ms: 700 },
  ];

  // His bird in the flight: the cape vulture, ghost-fire showing through its ribs, rust falling behind.
  BIRDS[NAME] = {
    id: "gyps-coprotheres", edge: [GFD], essence: [GF, GFD], trail: [RUST, GFD, GFX],
    colours: () => ({}),
    marks: () => {},
    aura: (nx, ny, w, f) => [["dots", GFD, ...scatter(nx, ny + 3, w / 2 - 2, 5, 4, f % 5)], ["dots", RUST, ...scatter(nx, ny + 5, w / 2, 6, 4, 50 + (f % 5))]],
  };
  HEADS[NAME] = { rows: [
    "...YUN...", ".YYUUNX..", ".hoOkeOa.", ".oOOOOabB", "..pOOpQ.B", "...PP....",
  ], pal: { Y: "#7a6650", U: "#5e4a36", N: "#46341f", X: "#2e2012", h: "#e8e2cc", o: BONE, O: "#b4aa8c", p: BONED, P: "#5e5444", Q: "#34302a", k: INK, e: GF, a: "#6e5c48", b: "#3e3228", B: "#1e1814" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
