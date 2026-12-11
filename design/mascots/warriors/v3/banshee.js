// Era III. The Weeping Banshee's own clips, every one of them here. Who she is, in every clip: an
// Egyptian vulture who died grieving and never stopped. She does not walk, she hovers, a whole pixel
// at a time, her long white hair drifting a beat behind her; a tear of ghost-fire wells in her eye and
// falls, and when she must be heard she keens, and the keen leaves her beak as rings. Two things are
// hers alone. The silver comb: she draws it down her hair when she is idle or vain, taps her beak
// with it when she thinks, and loose strands drift off it. And the ford: she is the washer at the
// ford, and her work is a burial shroud washed in a basin of ghost-fire, wrung out and lifted until it
// goes up as a soul. She fades where the others flinch, and is simply not there for the sirens. The
// clips that speak to you turn her to you ("front", crypt.js), her hands clasped at her breast. Her
// mourners follow her: a great pale moth, a ghost lamb and a will-o'-the-wisp.
{
  const NAME = "Weeping Banshee";
  const GF = "#6af0c8", GF2 = "#d2fff2", GFD = "#24a088", GFX = "#145a50";
  const BONE = "#ece2c8", BONED = "#b0a07e", PALE = "#d6dfe9", MIST = "#98a5b8", INK = "#120e14";
  const HAIR = "#e2e0e6", HAIRD = "#b8b6c2", SILVER = "#cfd6e4", SILVERD = "#6c7488";
  const STONE = "#5a5866", STONED = "#3e3c48", STONEL = "#7a7886", WAX = "#ece4cc", FLAME = "#fbb43a", PLUM = "#55285e";
  const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff", GREEN = "#7ad86a";
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    if (a.recolor || p.recolor) o.recolor = { ...a.recolor, ...p.recolor };
    return o;
  }, {});
  const war = WARRIORS.find((w) => w.name === NAME);

  // She thins toward the dark: every flat colour of hers mixed toward it, all but the fire in her eyes,
  // her tear and her circlet's drop.
  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const mix = (c, t) => "#" + rgb(c).map((v, i) => Math.round(v + (rgb("#16141c")[i] - v) * t).toString(16).padStart(2, "0")).join("");
  const fade = (t) => Object.fromEntries(Object.entries(war.regions).filter(([k]) => !"efdD".includes(k)).map(([k, r]) => [k, mix(r.c, t)]));
  const DIM = fade(0.45), GONE = fade(0.8);

  // Her parts that move on their own.
  const HEM = (dx) => ({ hem: { rows: [27, 34], dx } });
  // Her hair streams back behind her (side): the long fall, its near edge kept.
  const DRIFT = (dx) => ({ moves: [{ chars: "twWgG", rows: [10, 30], cols: [0, 6], dx, to: "W" }] });
  // Her crest stands up (side and front).
  const UP = { moves: [{ chars: "twWgG", rows: [0, 3], cols: [8, 22], dy: -1, to: "w" }] };
  // Her beak opens (side, the lower mandible; front, the hook drops).
  const JAW = { moves: [{ chars: "vK", rows: [8, 8], cols: [22, 29], dy: 1 }] };
  const JAWF = { moves: [{ chars: "vbK", rows: [10, 12], cols: [13, 17], dy: 1 }] };
  // Turned to you, her two curtains of hair flare out.
  const FLARE = { moves: [{ chars: "twWgG", rows: [12, 30], cols: [0, 10], dx: -1, to: "A" }, { chars: "twWgG", rows: [12, 30], cols: [20, 29], dx: 1, to: "A" }] };
  const F = { side: "front" };
  // The hover: whole pixels, the hem lagging a beat behind.
  const BOB = [0, -1, -2, -1];
  const hover = (k) => ({ dy: BOB[k % 4], ...HEM(k % 4 < 2 ? 1 : -1) });

  // Her long bone fingers: held out, palm up, palm down, closed on something, pointing.
  const FING = { side: ["hhhh.", ".hHhh", "h.h.."], up: ["h.h.h", "hhhhh", ".hHh."], down: [".hHh.", "hhhhh", "h.h.h"], fist: [".hh.", "hHhh", ".hh."], point: ["hhhhh", ".hH..", "....."] };
  const hand = (x, y, k = "side", dy = 0) => pix(x - 2, y - 1 + dy, FING[k], { h: BONE, H: BONED });
  // Her near arm (side): the hand at rest leaves the drawing, a sleeve of the shroud reaches out.
  const DROP = { chars: "hH", rows: [20, 24], cols: [21, 28] };
  const BH = (x, y, k = "side", dy = 0) => ({ drop: DROP, draw: [["sleeve", 20, 13, x, y, "wraith", null, 1]], vfx: hand(x, y, k, dy) });
  // Both arms turned to you (front): the clasped hands leave her breast. `r` and `l` are [x, y, fingers].
  const DROPF = { chars: "hH", rows: [15, 19], cols: [11, 18], to: "a" };
  const LDOWN = [9, 21, "down"], RDOWN = [21, 21, "down"];
  const FH = (r, l, dy = 0) => ({ side: "front", drop: DROPF, draw: [["sleeve", 20, 13, r[0], r[1], "wraith", null, 1], ["sleeve", 10, 13, l[0], l[1], "wraith", null, 1]], vfx: [...hand(r[0], r[1], r[2], dy), ...hand(l[0], l[1], l[2], dy)] });

  // Her tear: a bright head and a darker tail, two pixels.
  const tear = (x, y) => [["dots", GF2, x, y], ["dots", GFD, x, y - 1]];
  const mist = (...xy) => ["dots", MIST, ...xy];
  // The keen: rings out of her beak (side, from its tip; front, down from the hook).
  const keen = (r, c, r2, c2, x = 28) => [["arc", x, 7, r, -50, 50, c, 1], ...(r2 ? [["arc", x, 7, r2, -40, 40, c2, 1]] : [])];
  const keenF = (r, c) => [["arc", 15, 12, r, 35, 145, c, 1]];
  // The silver comb: its bar with the drop of fire, the teeth under it.
  // Outlined in ink, or it is lost on her white hair.
  const comb = (x, y, lit) => pix(x - 1, y - 1, ["kkkkkkk", "kCcfcCk", "kckckck", ".k.k.k."], { k: INK, C: SILVERD, c: SILVER, f: lit ? GF2 : GF });
  // A loose strand of her hair.
  const strand = (x, y) => ["dots", HAIRD, x, y, x, y + 1, x + 1, y + 2];
  // The ford: a stone basin on a pedestal, full of ghost-fire water; `k` moves its ripples and `cloth`
  // is the shroud lying in it.
  const basin = (k, cloth) => [...pix(23, 22, [
    "T.......T", "TwwwwwwwT", ".TTTTTTT.", "..SsSSS..", "...SsS...", "....sS...", "....sS...", "....sS...", "....sS...", "....sS...", "....sS...", "..SSsSSS.", ".SSSSSSSS",
  ], { T: STONEL, S: STONED, s: STONE, w: GFD }), ["dots", GF, 24 + (k % 3) * 2, 23, 28 + (k % 2) * 2, 23], ...(cloth ? [["dots", PALE, 25, 23, 26, 23, 27, 23], ["dots", MIST, 28, 23]] : [])];
  // The shroud lifted out of the water, hanging from her fist: `w` wrung (narrow), `lit` glowing.
  const cloth = (x, y, w, lit) => pix(x, y, w ? [".p.", "pP.", ".pP", "pP.", ".p."] : ["pPp", "pPp", "pPp", "pP.", "p.."], { p: lit ? GF2 : "#f4f8fc", P: lit ? GF : PALE });
  const drips = (x, y, k) => ["dots", GF, x, y + (k % 3) * 2, x + 1, y + 3 + (k % 2) * 2];
  // A soul of ghost-fire, small or swelled.
  const soul = (x, y, big) => pix(x - (big ? 2 : 1), y - (big ? 2 : 1), big ? [".gGg.", "gGWGg", "GWWWG", "gGWGg", ".gGg."] : [".g.", "gWg", ".g."], { g: GFD, G: GF, W: GF2 });
  // A moth of her mourners: wings up or down.
  const moth = (x, y, up, c = GF) => pix(x, y, up ? ["m...m", "mmamm", "..a.."] : ["mmamm", "m.a.m", "....."], { m: c, a: c === GF ? GFD : MIST });

  // Attack: the scream. She sinks to gather it, throws her head back with her arms flung behind her,
  // her hair streaming, and the keen leaves her as rings that travel and break whatever is in front
  // of her into cold shards.
  ACTIONS[NAME] = [
    P(BH(18, 19, "down"), { ...HEM(-1), dy: 1, head: [0, 1], recolor: { e: GFD }, ms: 220 }),
    P(BH(15, 14, "up"), DRIFT(-1), UP, JAW, { ...HEM(-1), head: [1, -1], recolor: { e: GF2, f: GF2 }, glow: 1, vfx: keen(3, GF2), ms: 110 }),
    P(BH(14, 12, "up", -1), DRIFT(-2), UP, JAW, { ...HEM(1), dy: -1, head: [1, -1], recolor: { e: "#ffffff", f: GF2 }, glow: 1, vfx: [...keen(5, GF, 3, GF2), ["arc", 34, 7, 4, -40, 40, GF2, 2]], ms: 90 }),
    P(BH(14, 12, "up", -1), DRIFT(-2), UP, JAW, { ...HEM(1), dy: -1, head: [1, -1], recolor: { e: "#ffffff", f: GF2 }, glow: 1, vfx: [...keen(4, GF2), ["arc", 40, 7, 6, -40, 40, GF, 2], ["arc", 34, 7, 4, -40, 40, GFD, 1]], ms: 90 }),
    P(BH(14, 12, "up", -1), DRIFT(-2), UP, JAW, { ...HEM(-1), dy: -1, head: [1, -1], recolor: { e: GF2 }, glow: 1, vfx: [["arc", 47, 7, 8, -40, 40, GF, 2], ["arc", 41, 7, 6, -40, 40, GFD, 1]], ms: 90 }),
    P(BH(15, 14, "up"), DRIFT(-1), { ...HEM(-1), head: [1, -1], vfx: [["arc", 54, 7, 9, -40, 40, GF2, 2], ["arc", 48, 7, 7, -40, 40, GFD, 1]], ms: 90 }),
    { ...HEM(1), head: [1, -1], vfx: [["burst", 58, 8, 5, GF2], ["dots", GF, 54, 2, 61, 4, 56, 13, 62, 12]], ms: 110 },
    { ...HEM(1), vfx: [["dots", GF2, 52, 0, 63, 3, 55, 16, 62, 15], ["dots", GFD, 57, 6, 60, 10]], ms: 130 },
    { vfx: [["dots", GFD, 51, 4, 63, 8, 54, 22, 60, 24], ["dots", GFX, 56, 28, 61, 31]], ms: 150 },
    { recolor: DIM, ms: 220 }, { ms: 360 },
  ];

  // Running: she does not run, she glides; the hem streams behind her and mist is her dust.
  RUN[NAME] = { back: { rows: [28, 34], cols: [4, 12] }, front: { rows: [28, 34], cols: [13, 24] }, hem: [27, 34], top: 20, dust: [6, 18] };

  // Done: the washer's work finished. She scrubs the shroud in the basin of ghost-fire, lifts it out
  // dripping, wrings it, and holds it up; it lights, it goes up as a soul, and she shuts her eyes.
  DONE[NAME] = [
    P(BH(26, 22, "down"), { head: [0, 1], vfx: basin(0, 1), ms: 200 }),
    P(BH(29, 22, "down"), { head: [0, 1], vfx: [...basin(1, 1), ["dots", GF2, 30, 20, 25, 21]], ms: 150 }),
    P(BH(26, 22, "down"), { head: [0, 1], vfx: [...basin(2, 1), ["dots", GF2, 24, 20, 29, 21]], ms: 150 }),
    P(BH(27, 13, "fist"), { head: [0, 1], vfx: [...basin(0), ...cloth(26, 14), drips(27, 19, 0)], ms: 220 }),
    P(BH(27, 13, "fist"), { head: [0, 0], recolor: { e: GF2 }, vfx: [...basin(1), ...cloth(26, 14, 1), drips(27, 19, 1), drips(26, 18, 2)], ms: 220 }),
    P(BH(27, 6, "fist", -1), { dy: -1, head: [0, -1], recolor: { e: GF2, f: GF2 }, glow: 1, vfx: [...basin(2), ...cloth(26, 6, 0, 1)], lamp: { x: 27, y: 8, r: 9, c: GF }, ms: 300 }),
    P(BH(27, 7, "up", -1), { dy: -1, head: [0, -1], glow: 1, blink: 1, vfx: [...basin(0), ...soul(27, 2, true)], lamp: { x: 27, y: 2, r: 9, c: GF }, ms: 300 }),
    { head: [0, -1], blink: 1, vfx: [...basin(1), ...soul(29, -4, false)], ms: 300 },
    { blink: 1, vfx: [...basin(2), ["dots", GFD, 31, -7]], ms: 300 },
    { vfx: basin(0), ms: 400 },
  ];

  // Approval: she turns to you, sinks a little to gather herself, then her crest stands, her hair
  // flares, her eyes go white and one short cry hangs over her as a "!" of ghost-fire.
  const BANG = (y, c) => ["dots", c, 14, y, 15, y, 14, y + 1, 15, y + 1, 14, y + 2, 15, y + 2, 14, y + 3, 15, y + 3, 14, y + 5, 15, y + 5, 14, y + 6, 15, y + 6];
  APPROVAL[NAME] = [
    { ...F, dy: 1, head: [0, 1], recolor: { e: GFD }, ms: 140 },
    P(F, UP, FLARE, { dy: -1, recolor: { e: "#ffffff", f: GF2 }, glow: 1, vfx: [BANG(-7, GF), ...keenF(2, GF2)], lamp: { x: 15, y: -3, r: 8, c: GF }, ms: 130 }),
    P(F, UP, FLARE, { dy: -1, recolor: { e: "#ffffff", f: GF2 }, glow: 1, vfx: [BANG(-7, GF2), ...keenF(4, GF)], lamp: { x: 15, y: -3, r: 8, c: GF }, ms: 280 }),
    P(F, UP, { recolor: { e: GF2 }, vfx: [BANG(-7, GF)], ms: 280 }),
    { ...F, blink: 1, vfx: [BANG(-7, GFD)], ms: 160 },
  ];

  // Search: she phases forward to look: gone from here, there a step ahead with a hand over her eyes,
  // peering; then she flickers back.
  SEARCH[NAME] = [
    { head: [1, 1], ms: 240 },
    { head: [1, 1], recolor: DIM, ms: 90 },
    { head: [1, 1], recolor: GONE, ms: 90 },
    { dx: 3, head: [1, 1], recolor: DIM, vfx: [mist(3, 20, 6, 26, 4, 30)], ms: 90 },
    P(BH(22, 4, "side"), { dx: 3, head: [2, 1], recolor: { e: GF2 }, ms: 360 }),
    P(BH(22, 4, "side"), { dx: 3, head: [2, 1], blink: 1, ms: 120 }),
    P(BH(22, 4, "side"), { dx: 3, head: [2, 1], recolor: { e: "#ffffff" }, glow: 1, fx: [["bang", 20, -6, GF]], ms: 360 }),
    { dx: 1, recolor: DIM, ms: 90 }, { ms: 260 },
  ];

  // Fail: she weeps. Her head bows, her hand goes to her face, tears of ghost-fire run and fall one
  // after another, she fades with each, and they gather in a pool of light under her hem.
  const pool = (n, c) => ["dots", c, ...[17, 18, 16, 19, 15, 20, 14, 21].slice(0, n * 2).flatMap((x) => [x, 35])];
  FAIL[NAME] = [
    { head: [0, 1], recolor: { e: GFD }, ms: 220 },
    { head: [0, 1], recolor: { e: GFD }, vfx: tear(18, 13), ms: 200 },
    P(BH(21, 9), { head: [0, 2], band: 1, recolor: { e: GFD }, vfx: [...tear(18, 19), ...tear(18, 14)], ms: 220 }),
    P(BH(20, 8), { head: [0, 2], band: 1, recolor: { ...DIM, e: GFD }, vfx: [...tear(18, 25), ...tear(18, 19)], ms: 220 }),
    P(BH(20, 8), { head: [0, 2], band: 1, recolor: { ...DIM, e: GFD }, vfx: [...tear(18, 31), ...tear(18, 25), pool(1, GFD)], ms: 220 }),
    P(BH(20, 8), { head: [0, 2], band: 1, recolor: { ...DIM, e: GFD }, vfx: [...tear(18, 31), pool(2, GF)], lamp: { x: 18, y: 34, r: 5, c: GF }, ms: 260 }),
    P(BH(20, 8), { head: [0, 2], band: 1, blink: 1, recolor: GONE, vfx: [pool(3, GF), pool(1, GF2)], lamp: { x: 18, y: 34, r: 6, c: GF }, ms: 520 }),
    { head: [0, 2], band: 1, recolor: DIM, vfx: [pool(4, GFX)], ms: 800 },
  ];

  // Hello: she turns to you, the long bone fingers rise to her shoulder and wave twice, her hair
  // flaring with each wave, and sink back to her breast.
  HELLO[NAME] = [
    P(FH([21, 15, "down"], LDOWN), { ms: 140 }),
    P(FH([24, 6, "up"], LDOWN, -1), { dy: -1, ms: 160 }),
    P(FH([26, 5, "up"], LDOWN, -1), FLARE, { dy: -1, ms: 160 }),
    P(FH([23, 6, "up"], LDOWN, -1), { dy: -1, ms: 160 }),
    P(FH([26, 5, "up"], LDOWN, -1), FLARE, { dy: -1, recolor: { f: GF2 }, ms: 160 }),
    P(FH([24, 6, "up"], LDOWN, -1), { dy: -1, blink: 1, ms: 200 }),
    P(FH([21, 15, "down"], LDOWN), { ms: 160 }),
    { ...F, ms: 400 },
  ];

  // The roll of the dead she reads: a black-edged scroll hanging from her fist, unrolled `n` lines,
  // the name at `lit` burning.
  const scroll = (n, lit, dy, wet) => pix(24, 13 + dy, ["CccccC", ...Array.from({ length: n }, (_, i) => (i === n - 1 ? "kkkkkk" : i === lit ? "kpggpk" : i % 2 ? "kppppk" : "kpllpk"))].map((r, i) => (wet && i === lit + 1 ? r.replace("gg", "GG") : r)),
    { C: SILVERD, c: SILVER, k: INK, p: PALE, l: MIST, g: GF, G: GF2 });

  UNIQUE[NAME] = {
    // Thinking: she taps her beak with the silver comb as she hovers; its drop of fire winks.
    think: { loop: true, frames: [0, 1, 2, 3].map((k) => { const h = hover(k); return P(BH(25, 11, "fist", h.dy), {
      ...h, ...(k % 2 ? DRIFT(-1) : {}), head: [0, k === 2 ? -1 : 0], blink: k === 3 ? 1 : 0,
      vfx: [...comb(24, 8 + h.dy - (k === 1 ? 1 : 0), k === 1), ...(k === 2 ? [mist(14, -3, 12, -5)] : [])], ms: k === 3 ? 180 : 320 }); }) },
    // Reading: the roll of the dead, unrolled from her fist and read name by name; at the end a tear
    // falls on the last name and it flares.
    read: { loop: true, frames: [0, 1, 2, 3, 4, 5, 6].map((k) => { const h = hover(k), n = Math.min(4 + k * 2, 11), lit = Math.min(k, 4) * 2; return P(BH(27, 13, "fist", h.dy), { ...h, head: [1, 2], blink: k === 6 ? 1 : 0,
      vfx: [...scroll(n, lit, h.dy, k === 6), ...(k === 5 ? tear(19, 13 + h.dy) : [])], lamp: k === 6 ? { x: 27, y: 22, r: 5, c: GF } : undefined, ms: k < 5 ? 420 : 300 }); }) },
    // Asking: turned to you, a fingertip at her beak, she tilts her head one way and the other; a "?"
    // of mist rises over her and burns.
    question: { loop: true, frames: [
      { ...F, head: [0, 1], ms: 200 },
      P(FH([17, 12, "side"], LDOWN), { head: [1, 1], fx: [["ask", 22, -4, MIST]], ms: 220 }),
      P(FH([17, 12, "side"], LDOWN), { head: [1, 1], recolor: { e: GF2 }, fx: [["ask", 22, -6, GFD]], ms: 260 }),
      P(FH([17, 12, "side"], LDOWN), { head: [1, 1], recolor: { e: GF2 }, fx: [["ask", 22, -7, GF]], ms: 420 }),
      P(FH([17, 12, "side"], LDOWN), { head: [-1, 1], fx: [["ask", 22, -7, GF]], ms: 320 }),
      P(FH([17, 12, "side"], LDOWN), { head: [-1, 1], blink: 1, fx: [["ask", 22, -7, GFD]], ms: 140 }),
    ] },
    // Listening: the sound comes to her as rings, nearer each beat; her crest lifts, her hair streams
    // back, she turns to it and holds still to hear the last of it.
    listen: { loop: true, frames: [
      { ...hover(0), head: [0, 0], vfx: [["arc", 38, 6, 7, 150, 210, GFX, 1]], ms: 220 },
      { ...hover(1), head: [1, 0], vfx: [["arc", 36, 6, 6, 150, 210, GFD, 1], ["arc", 38, 6, 8, 155, 205, GFX, 1]], ms: 220 },
      P(UP, DRIFT(-1), { ...hover(2), head: [1, 0], recolor: { e: GF2 }, vfx: [["arc", 34, 6, 5, 150, 210, GF, 1], ["arc", 36, 6, 7, 155, 205, GFD, 1]], ms: 240 }),
      P(UP, DRIFT(-1), { ...hover(2), head: [2, 0], recolor: { e: GF2 }, glow: 1, vfx: [["arc", 32, 6, 4, 150, 210, GF2, 1], ["arc", 34, 6, 6, 155, 205, GF, 1]], ms: 420 }),
      { ...hover(3), head: [1, 0], blink: 1, ms: 140 },
      { ...hover(0), head: [1, 0], ms: 260 },
    ] },
    // Speaking: turned to you, she speaks in a low keen; small rings leave her hook with each word.
    speak: { loop: true, frames: [
      P(F, JAWF, { vfx: keenF(3, GF), ms: 150 }),
      { ...F, vfx: keenF(5, GFD), ms: 130 },
      P(F, JAWF, { recolor: { f: GF2 }, vfx: keenF(3, GF2), ms: 150 }),
      { ...F, blink: 1, vfx: keenF(6, GFX), ms: 110 }, { ...F, ms: 300 },
    ] },
    // Swallowing: she draws a thread of mist in through her open beak; it runs down into her and she
    // grows solid for a moment, her eyes bright.
    swallow: { loop: false, frames: [
      { recolor: DIM, vfx: [mist(33, 5, 34, 5, 32, 7, 33, 7)], ms: 200 },
      P(JAW, { recolor: DIM, vfx: [mist(30, 6, 31, 6, 29, 8, 30, 8, 33, 6)], ms: 180 }),
      P(JAW, { vfx: [mist(26, 8, 27, 8, 28, 9)], ms: 160 }),
      { band: 1, vfx: [["dots", MIST, 19, 12, 19, 13]], ms: 160 },
      { band: 1, recolor: { e: GF2 }, glow: 1, vfx: [["dots", GF, 17, 17, 18, 17, 17, 18, 18, 18]], lamp: { x: 17, y: 17, r: 6, c: GF }, ms: 220 },
      { recolor: { e: GF2 }, ms: 220 }, { blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Preening: she draws the silver comb down her long hair from the crown to the tips; strands come
    // loose and drift down behind it, and the drop of fire in the comb winks at the end.
    preen: { loop: false, frames: [
      { head: [0, -1], vfx: [...comb(11, 1), ...hand(13, 0, "fist")], ms: 240 },
      P(DRIFT(-1), { head: [0, -1], vfx: [...comb(9, 7), ...hand(11, 6, "fist")], ms: 200 }),
      P(DRIFT(-1), { vfx: [...comb(7, 13), ...hand(9, 12, "fist"), strand(12, 9)], ms: 200 }),
      P(DRIFT(-1), { vfx: [...comb(5, 19), ...hand(7, 18, "fist"), strand(11, 14), strand(13, 10)], ms: 200 }),
      { vfx: [...comb(3, 25), ...hand(5, 24, "fist"), strand(10, 20), strand(12, 16)], ms: 220 },
      { recolor: { f: GF2 }, vfx: [...comb(2, 29, 1), ...hand(4, 28, "fist"), strand(9, 27), strand(11, 22)], fx: [["spark", 4, 28, GF2]], ms: 260 },
      { blink: 1, vfx: [strand(9, 32), strand(11, 29)], ms: 200 },
      { vfx: [["dots", HAIRD, 9, 34, 10, 34, 11, 34, 12, 34]], ms: 400 },
    ] },
    // Startled: she flickers out and back in a step away, her crest standing up.
    startle: { loop: false, frames: [
      { recolor: GONE, fx: [["bang", 20, -7, GF]], ms: 90 },
      P(UP, { dx: -2, recolor: { e: "#ffffff" }, glow: 1, fx: [["bang", 20, -7, GF]], ms: 120 }),
      { dx: -2, recolor: DIM, ms: 70 },
      P(UP, DRIFT(-1), { dx: -2, recolor: { e: GF2 }, fx: [["bang", 20, -7, GF]], ms: 300 }),
      { dx: -1, blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Basking: there is no sun for her; she keeps a vigil by one candle in a silver holder, her face
    // lit from below, her fingers cupped round the flame as it leans and stands with her breath.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => { const h = hover(k); return P(BH(27, 15, "fist", h.dy), { ...h, head: [0, 1], blink: k === 3 ? 1 : 0,
      vfx: pix(25, 5 + h.dy, [k % 2 ? "..f.." : ".f...", ".fFf.", ".fFf.", "..F..", ".kWk.", ".wWk.", ".wwk.", ".wWk.", ".wwk.", "kCcCk"], { f: FLAME, F: "#fff1a8", w: WAX, W: "#c8bea4", k: INK, C: SILVERD, c: SILVER }),
      lamp: { x: 27, y: 8 + h.dy, r: 10, c: "#ffb050" }, ms: 420 }); }) },
    // Threatening: she sinks first, gathering it, then rises to her full height, bone claws raised; the
    // hair streams, her eyes go white and the keen comes out wide and loud.
    threat: { loop: true, frames: [
      P(BH(20, 19, "down"), { ...HEM(-1), dy: 1, head: [0, 1], recolor: { e: GF2 }, ms: 200 }),
      P(BH(25, 5, "up", -2), DRIFT(-2), UP, JAW, { ...HEM(1), dy: -2, head: [1, -1], recolor: { e: "#ffffff", f: GF2 }, glow: 1, vfx: keen(6, GF2, 3, GF), ms: 260 }),
      P(BH(25, 4, "up", -3), DRIFT(-2), UP, JAW, { ...HEM(-1), dy: -3, dx: 1, head: [1, -1], recolor: { e: "#ffffff" }, glow: 1, vfx: keen(9, GF, 6, GF2), fx: [["vein", 20, -8, GF]], ms: 90 }),
      P(BH(25, 4, "up", -3), DRIFT(-2), UP, JAW, { ...HEM(1), dy: -3, dx: -1, head: [1, -1], recolor: { e: "#ffffff" }, glow: 1, vfx: keen(9, GF, 6, GF2), fx: [["vein", 20, -8, GF]], ms: 90 }),
      P(BH(25, 5, "up", -2), DRIFT(-1), { ...HEM(-1), dy: -2, head: [1, -1], recolor: { e: GF2 }, glow: 1, vfx: keen(10, GFD, 7, GF), ms: 300 }),
    ] },
    // Gaping: her beak opens wide on a silent wail; one ring comes out, grows and thins away.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 300 },
      P(JAW, { head: [0, -1], blink: 1, ms: 300 }),
      P(JAW, { head: [0, -1], blink: 1, vfx: [["ring", 30, 8, 2, 2, MIST, false]], ms: 260 }),
      { head: [0, -1], vfx: [["ring", 32, 7, 3, 3, GFD, false]], ms: 220 },
      { head: [0, -1], vfx: [["ring", 34, 6, 4, 4, GFX, true]], ms: 220 },
      { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Taking off: she rises as she thins, her hem coming apart into mist; at the top she becomes the
    // Egyptian vulture (transform.js).
    fly: { loop: true, frames: [
      { ...HEM(1), vfx: [mist(8, 35, 16, 35)], ms: 180 },
      { ...HEM(-1), dy: -1, recolor: { m: "#3a4252", M: "#252a36" }, glow: 1, vfx: [mist(6, 35, 12, 36, 18, 35)], ms: 140 },
      { ...HEM(1), dy: -3, recolor: { m: "#2c333e", M: "#1e222c", e: GF2 }, glow: 1, vfx: [mist(7, 37, 14, 38, 20, 37)], ms: 140 },
      { ...HEM(-1), dy: -5, recolor: { m: "#232a34", M: "#181c24", e: GF2 }, glow: 1, vfx: [mist(9, 39, 16, 40)], ms: 160 },
      { dy: -6, recolor: { m: "#232a34", M: "#181c24" }, glow: 1, vfx: [["dots", GFD, 11, 41, 15, 42]], ms: 180 },
    ] },
    // Editing: the washer at work. She scrubs the shroud in the basin of ghost-fire, back and forth,
    // splashing, and the water's light plays up on her face.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => P(BH(k % 2 ? 29 : 25, 22, "down"), { head: [0, 1], blink: k === 3 ? 1 : 0,
      vfx: [...basin(k, 1), ["dots", k % 2 ? GF2 : GF, k % 2 ? 31 : 24, 20, k % 2 ? 27 : 28, 21]], lamp: { x: 27, y: 22, r: 7, c: GF }, ms: 200 })) },
    // Planning: she points out the ford's stepping stones across the dark water, and a rune of
    // ghost-fire lights on each in turn.
    plan: { loop: true, frames: [0, 1, 2, 3, 3].map((n, k) => P(BH(25 + Math.min(n, 2) * 3, 16, "point"), { head: [1, 2], blink: k === 4 ? 1 : 0, recolor: n === 3 ? { e: GF2 } : {},
      vfx: [["dots", GFX, 21, 35, 23, 35, 27, 35, 31, 35, 33, 35], ...[0, 1, 2].flatMap((i) => pix(22 + i * 4, 33, [i < n ? ".ff." : "....", "sSSs"], { s: STONED, S: STONEL, f: GF }))],
      lamp: n ? { x: 22 + (n - 1) * 4 + 2, y: 33, r: 4, c: GF } : undefined, ms: k === 3 ? 420 : 280 })) },
    // A helper: she opens her hand and two moths of ghost-fire flutter off it on her errand.
    subagent: { loop: true, frames: [
      P(BH(26, 13, "up"), { head: [1, 1], ms: 220 }),
      P(BH(26, 13, "up"), { head: [1, 1], recolor: { e: GF2 }, vfx: [...moth(24, 9, true), ...moth(28, 10, false, GFD)], ms: 160 }),
      P(BH(26, 13, "up"), { head: [1, 0], vfx: [...moth(25, 5, false), ...moth(30, 8, true, GFD)], ms: 140 }),
      { head: [1, 0], vfx: [...moth(27, 1, true), ...moth(31, 5, false, GFD)], ms: 140 },
      { head: [1, 0], vfx: [...moth(29, -3, false), ...moth(32, 1, true, GFD)], ms: 140 },
      { head: [1, 0], vfx: [["dots", GFX, 32, -6, 33, -2]], ms: 160 },
      { blink: 1, ms: 300 },
    ] },
    // The web: she sends one long cry out and waits; far away it echoes, and the echo comes back to her.
    web: { loop: true, frames: [
      P(JAW, { head: [1, -1], recolor: { e: GF2 }, vfx: keen(3, GF2), ms: 140 }),
      { head: [1, -1], vfx: [["arc", 30, 7, 4, -40, 40, GF, 1]], ms: 120 },
      { head: [1, -1], vfx: [["arc", 33, 7, 5, -30, 30, GFD, 1]], ms: 120 },
      { head: [1, 0], ms: 300 },
      P(UP, { head: [2, 0], recolor: { e: GF2 }, vfx: [["arc", 34, 6, 3, 150, 210, GFD, 1]], ms: 160 }),
      P(UP, { head: [2, 0], recolor: { e: GF2 }, glow: 1, vfx: [["arc", 31, 6, 2, 150, 210, GF, 1]], fx: [["star", 30, -3, GF2]], ms: 260 }),
      { head: [1, 0], blink: 1, ms: 260 },
    ] },
  };

  // Her mourners, the small lost things that follow her: a great pale moth, a ghost lamb, and a
  // will-o'-the-wisp that lights her way.
  const WOOL = "#dfe6ee", WOOLD = "#98a5b8", LILY = "#eef0ea", STEM = "#4e6a4a";
  const bigMoth = (f) => { const y = 1 + [0, -1, 0, 1][f % 4]; return pix(27, y, f % 2 ? [
    "mm.......mm", "mmm..f..mmm", "mmmm.a.mmmm", ".mgmmammgm.", "..mmmammm..", "...m.a.m...", "..........."] : [
    "...........", "....f.f....", "mmmm.a.mmmm", "mgmmmammmgm", "mmmmmammmmm", ".mm..a..mm.", "..m.....m.."], { m: PALE, a: MIST, g: GF, f: MIST }); };
  const lamb = (x, f) => pix(x, 24, [
    "..........ww.", ".........wwkw", "..wwwwwwwwwwB", ".wwwwwwwwwww.", "wwWwwWwwWww..", "wwwwwwwwwww..", ".wWwwWwwWw...", "..wwwwwwww...", "..h.h...h.h..", f % 2 ? "..h..h..h..h." : "...h.h...h.h.", "...........",
  ], { w: WOOL, W: WOOLD, k: INK, B: "#c8a0a0", h: BONE });
  const wisp = (x, f) => { const y = 14 + [0, -1, -2, -1][f % 4]; return [...pix(x, y, ["...g...", "..gGg..", ".gGWGg.", "gGWWWGg", ".gGWGg.", "..gGg..", "...g..."], { g: GFD, G: GF, W: GF2 }), ["dots", GFX, x + 3, y + 8 + (f % 2), x + 2, y + 10]]; };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => ({
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0, recolor: f === 6 ? { e: GF2 } : {}, glow: f === 6 ? 1 : 0, ...HEM(f % 2 ? 1 : -1), ...(f % 4 === 1 ? DRIFT(-1) : {}),
    vfx: [...bigMoth(f), ...(n >= 2 ? lamb(37 + (f % 4 === 1 ? 1 : 0), f) : []), ...(n === 3 ? wisp(52, f) : [])],
    lamp: n === 3 ? { x: 55, y: 16, r: 10, c: GF } : undefined,
    fx: n >= 2 && f === 2 ? [["heart", 46, 19, "#e8a0b0"]] : [], ms: 260 })) });
  // A lily in her hand that drops a petal at a time while she waits, `k` gone.
  const lily = (k, dy = 0) => {
    const full = ["l...l", "ll.ll", ".lYl.", "lllll", ".lll."], order = [[0, 0], [4, 0], [0, 1], [4, 1], [0, 3], [4, 3]];
    const g = full.map((r) => [...r]);
    order.slice(0, k).forEach(([x, y]) => { g[y][x] = "."; if (y === 0) g[1][x] = "."; });
    return [...pix(27, 8 + dy, [...g.map((r) => r.join("")), "..s..", "..s..", "..s..", "..s.."], { l: LILY, Y: "#e8d070", s: STEM }),
      ...(k ? [["dots", LILY, 28 + (k % 3), 16 + k * 3, 29 + (k % 3), 16 + k * 3]] : [])];
  };
  const sirens = (k) => [["dots", k % 2 ? SIREN : COP, 0, -6, 1, -6, 0, -5, 1, -5], ["dots", k % 2 ? COP : SIREN, 28, -7, 29, -7, 28, -6, 29, -6]];
  // A swarm of moths bursting out round her, `k` steps out.
  const mothBurst = (k, c) => [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1]].flatMap(([dx, dy], i) => moth(13 + dx * (5 + k * 3), 9 + dy * (4 + k * 2), (k + i) % 2 === 0, c));
  // Her partner in the waltz: the shroud she washed, empty, its hood dark.
  const partner = (x, y) => pix(x, y, [
    "...pPp...", "..pPkPp..", "..pkkkp..", "...pPp...", "..pPPPp..", ".pPPPPPp.", ".pPPmPPp.", "pPPPmPPPp", "pPPPmPPPp", "pPPmPmPPp", "pPPmPmPPp", "pP.p.P.Pp", ".p..p..p.",
  ], { p: PALE, P: MIST, m: "#647088", k: INK });

  Object.assign(UNIQUE[NAME], {
    // Dancing: a slow lonely waltz with the shroud she washed, empty, her hand in its sleeve. They turn
    // round each other, her hair and hem streaming, a moth keeping time.
    dance: { loop: true, cw: AW, frames: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const dx = [0, 1, 2, 1, 0, -1, -2, -1][k], dy = [0, -1, -2, -1, 0, -1, -2, -1][k];
      return P(BH(30 - dx, 15, "up", dy), { ...HEM(dx > 0 ? -1 : 1), ...(k % 2 ? DRIFT(-1) : {}), dx, dy, head: [1, 0], recolor: k === 2 ? { e: GF2 } : {}, glow: k === 2 ? 1 : 0,
        vfx: [...partner(31 - dx * 2, 12 - dy), ...moth(22 + Math.round(Math.cos(k * 0.8) * 10), 0 + Math.round(Math.sin(k * 0.8) * 3), k % 2 === 0)],
        fx: k % 4 === 0 ? [["note", 4, -5, GF]] : [], ms: 220 }); }) },
    // Context nearly full: too many voices. Turned to you, her hands over her ears, faint wails close in
    // from both sides, more each beat, and she fades and bows under them.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => P(FH([21, 6, "side"], [9, 6, "side"], n > 2 ? 1 : 0), { head: [0, n > 1 ? 1 : 0], dy: n > 2 ? 1 : 0, recolor: n > 1 ? DIM : {},
      vfx: [[33 - n * 2, 7, 150, 210], [-3 + n * 2, 7, -30, 30], [31 - n, 20, 150, 210], [-1 + n, 20, -30, 30]].slice(0, n + 1).map(([x, y, a0, a1], i) => ["arc", x, y, 5, a0, a1, i % 2 ? GFD : MIST, 1]),
      fx: n === 3 ? [["drop", 22, 0, GF]] : [], ms: n === 3 ? 520 : 380 })) },
    // A tool failed and the job goes on: her hem snags, she flickers out of sight and back a little
    // lower, and smooths the shroud with her hand.
    stumble: { loop: false, frames: [
      { ...HEM(2), head: [1, 1], recolor: { e: "#ffffff" }, vfx: [mist(10, 34, 14, 35)], fx: [["bang", 15, -7, GF]], ms: 130 },
      { dy: 1, recolor: GONE, ms: 90 }, { dy: 2, recolor: DIM, ms: 90 }, { dy: 2, recolor: GONE, ms: 70 },
      { dy: 1, head: [0, 1], ms: 240 },
      P(BH(20, 22, "down", 1), { dy: 1, head: [0, 1], ms: 220 }), P(BH(21, 27, "down"), { head: [0, 1], vfx: [mist(16, 29)], ms: 220 }), { ms: 400 },
    ] },
    // Before she sleeps: her beak opens in a long yawn that is half a sigh, mist pours out, and she
    // fades a shade.
    yawn: { loop: false, frames: [
      { ms: 340 },
      P(JAW, { head: [0, -1], blink: 1, vfx: [["puff", 29, 8, 1], mist(31, 6, 32, 9)], ms: 520 }),
      P(JAW, { head: [0, -1], blink: 1, recolor: DIM, vfx: [["puff", 31, 7, 2], mist(33, 5, 32, 10)], ms: 460 }),
      { dy: 1, head: [0, 2], band: 1, blink: 1, recolor: DIM, ms: 900 },
    ] },
    // The user stopped her: turned to you mid-keen, she claps both bony hands over her beak, the ring
    // cut off, and fades back into the dark.
    stopped: { loop: false, frames: [
      P(F, JAWF, { recolor: { e: GF2, f: GF2 }, glow: 1, vfx: keenF(3, GF2), ms: 140 }),
      P(FH([18, 11, "up"], [12, 11, "up"]), { vfx: keenF(5, GFD), ms: 200 }),
      P(FH([18, 11, "up"], [12, 11, "up"]), { blink: 1, recolor: DIM, ms: 700 }),
      P(FH([18, 12, "up"], [12, 12, "up"], 1), { dy: 1, head: [0, 1], blink: 1, recolor: DIM, ms: 160 }),
      { ...F, head: [0, 1], recolor: DIM, ms: 700 },
    ] },
    // Out of turns until the plan resets: she holds a lily and waits while it drops its petals, one
    // at a time, fading a little as it empties.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(BH(29, 18, "fist", hover(k).dy), { ...hover(k), head: [1, 1], blink: k === 4 ? 1 : 0, recolor: k > 3 ? DIM : {},
      vfx: lily(k, hover(k).dy), fx: k === 2 ? [["zs", 18, -2, PALE]] : [], ms: 440 })) },
    // The checks passed: a happy keen, for once. Turned to you, both arms flung up, her hair flaring,
    // the rings come out bright and a swarm of moths bursts out of her shroud.
    celebrate: { loop: false, frames: [0, 1, 2, 3, 4].map((k) => P(FH([25, 2, "up"], [5, 2, "up"], k % 2 ? -2 : -1), UP, k % 2 ? FLARE : {}, JAWF, { dy: k % 2 ? -2 : -1,
      recolor: { e: "#ffffff", f: GF2 }, glow: 1,
      vfx: [...keenF(3 + k, k % 2 ? GF : GF2), ...mothBurst(k, k % 2 ? GF2 : PALE)],
      fx: k === 2 ? [["star", 2, -6, GREEN], ["note", 26, -6, GF]] : [], ms: 210 })).concat([{ ...F, ms: 400 }]) },
    // The checks failed: sirens. She does what she does best: she is not there. Only her eyes and her
    // tear stay in the dark, blinking.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ head: [0, 1], blink: k === 3 ? 1 : 0, recolor: { ...GONE, e: GFD },
      vfx: sirens(k), fx: k ? [] : [["bang", 14, -7, SIREN]], ms: 200 })) },
    // An answer about to run out of time: she flickers fast, her eyes and her circlet go amber, and a
    // thin amber keen keeps starting.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ ...HEM(k % 2 ? 1 : -1), dx: k % 2, recolor: k % 2 ? { ...DIM, e: AMBER, f: AMBER } : { e: AMBER, f: AMBER },
      vfx: k % 2 ? [] : keen(3, AMBER), fx: k < 2 ? [["bang", 15, -7, AMBER]] : [["drop", 21, 1, GF]], ms: 140 })) },
    // Her mourners: the moth, then the lamb, then the wisp.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  });
  // Sleep: she sinks low and thins to mist, her hem coiling under her like smoke; she breathes in
  // and out of sight, and a moth settles on her crest.
  SLEEP[NAME] = [
    { dy: 1, head: [0, 2], band: 1, blink: 1, recolor: DIM, vfx: [["ring", 14, 34, 8, 2, MIST, true]], fx: [["zs", 22, -2, PALE]], ms: 1300 },
    { dy: 2, head: [0, 2], band: 1, blink: 1, recolor: GONE, vfx: [["ring", 14, 34, 9, 2, GFX, true], ...moth(13, -3, true)], fx: [["zs", 22, -2, PALE], ["z", 25, -7, MIST]], ms: 1000 },
    { dy: 2, head: [0, 2], band: 1, blink: 1, recolor: DIM, vfx: [["ring", 14, 34, 8, 2, MIST, true], ...moth(12, 0, false)], ms: 1000 },
    { dy: 1, head: [0, 2], band: 1, blink: 1, recolor: DIM, vfx: moth(12, 0, true), fx: [["z", 25, -7, MIST]], ms: 1300 },
    { dy: 1, head: [0, 2], blink: 1, recolor: DIM, vfx: moth(12, 0, false), ms: 700 },
  ];

  // Her bird in the flight: the Egyptian vulture, pale, a trail of mist behind it.
  BIRDS[NAME] = {
    id: "neophron", edge: [GFD], essence: [PALE, GFD], trail: [MIST, PALE, GFD],
    colours: () => ({}),
    marks: () => {},
    aura: (nx, ny, w, f) => [["dots", MIST, ...scatter(nx, ny + 3, w / 2, 7, 5, f % 5)], ["dots", GFD, ...scatter(nx, ny + 2, w / 2 - 2, 5, 3, 60 + (f % 5))]],
  };
  HEADS[NAME] = { rows: [
    "tt.t.....", "twwcYY...", "wwwYkeYB.", "wwwYYYBbb", ".wwwYd.vK", "...wSw...",
  ], pal: { t: "#fbf9f5", w: "#b8b6c2", c: "#cfd6e4", Y: "#f2dc86", k: INK, e: GF, B: "#f0e8d4", b: "#c2b698", v: "#8a7e64", K: "#3a3230", d: GFD, S: "#8290a4" } };
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
