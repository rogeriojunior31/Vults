// Each warrior's own version of every island clip, one file per warrior. A clip must read at a glance:
// the island's mark for the state (dots, "?", waves, "z") stays, in the warrior's own colour and with
// their own gift.
const UNIQUE = {};

// A small picture from rows of letters, each letter a colour: one "dots" item per colour.
function pix(x0, y0, rows, colours) {
  const by = {};
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (colours[ch]) (by[ch] ??= []).push(x0 + x, y0 + y); }));
  // A picture: a brute's scaling moves it whole and keeps its pixels.
  return Object.entries(by).map(([ch, xy]) => Object.assign(["dots", colours[ch], ...xy], { pic: [x0, y0] }));
}

// Shared light colours (other warriors' files use them too).
const GOLD = "#f2d98a", PALE = "#fff1a8", WHITE = "#fff6c8", DEEP = "#d0a64a";
// A small sun in the top corner, rays out.
const SUNBALL = pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: DEEP, S: GOLD, W: "#ffffff" });

// Era I. The Pale Sun Cleric's own clips, every one of them here. Who he is, in every clip: a king
// vulture in holy orders, warm, a little grand, sure the sun is listening. He blesses everything (the
// crowd, his lunch, a lost coin), sings while he works, and preaches with the mace. His halo is his
// mood: it warms when he prays, beats amber while he waits on you, slips over his eyes when he dozes,
// burns red in his wrath and goes dark (he switches it off) when he would rather not be seen. The sun
// is his clock and his sign: it rises when he basks, crosses the sky while he waits, sets when time
// runs short, and his mace has a little sun for a head that blazes when he calls the light down. At
// rest the mace stands in his near hand; when that hand has other work he puts it away ("bare",
// core.js), and the clips that speak to you turn him to you ("front"). His crew is a small sun chapel:
// Wren, a dove, swings the censer; Brother Mole rings the bell; a scarab rolls a little sun along the
// ground, as scarabs have always done.
{
  const NAME = "Pale Sun Cleric";
  const SUN = "#ffd25a", AMBER = "#ffb347", EMBER = "#6b5a3a", RAGE = "#ff3a2a", INK = "#3a2a20";
  const COP = "#3a6aff", SIREN = "#ff4a5a", GREEN = "#7ad86a", SWEAT = "#8ab4ff", SMOKE = "#c8c4d4", WOOD = "#6e4a30";
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});

  // His arms: a sleeve a step lighter than the robe, 3 px, and a leather hand; `up` shows the palm. The
  // near arm in profile, the far one behind it, and both arms of the front view, each over its own
  // hanging arm (or the arm on the mace), which it drops.
  const ARM = "ulmCDF";
  const arm = (sx, sy, cols) => (x, y, up) => ({ drop: { chars: ARM, rows: [13, 22], cols }, draw: [["sleeve", sx, sy, x, y, "ivoryS", null, 1], ["glove", x, y, "leather", up]] });
  const RH = arm(14, 13, [13, 24]), LH = arm(10, 13, [3, 9]);
  const RHF = arm(18, 13, [16, 21]), LHF = arm(9, 13, [6, 11]);
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  // The mace in his near hand, its grip at (hx, hy), the head at `ang` (-90 is up); with `two` the far
  // hand holds the shaft too, a little below.
  const MC = (hx, hy, ang, two) => {
    const t = (ang * Math.PI) / 180, fx = Math.round(hx - Math.cos(t) * 4), fy = Math.round(hy - Math.sin(t) * 4);
    return { side: "bare", drop: { chars: ARM, rows: [13, 22], cols: [3, 24] },
      draw: [...(two ? [["sleeve", 10, 13, fx, fy, "ivoryS", null, 1]] : []), ["sleeve", 14, 13, hx, hy, "ivoryS", null, 1], ["weapon", hx, hy, ang],
        ...(two ? [["fist", fx, fy, "leather"]] : []), ["fist", hx, hy, "leather"]] };
  };
  // The same, turned to you: the mace in his right hand, at your right.
  const MCF = (hx, hy, ang) => ({ side: "front", drop: { chars: ARM, rows: [13, 22], cols: [16, 21] },
    draw: [["sleeve", 18, 13, hx, hy, "ivoryS", null, 1], ["weapon", hx, hy, ang], ["fist", hx, hy, "leather"]] });
  const STAND = [22, 19]; // where his hand holds the mace upright in the front view

  // The halo: its colour is his mood; `HALO` moves the ring by itself.
  const halo = (O, o = O) => ({ recolor: { O, o } });
  const LIT = halo(PALE, "#ffffff"), BLAZE = halo("#ffffff"), DIM = halo("#8a7a5a", "#a08850"), DARK = halo("#2e2a36");
  const HALO = (dy, dx = 0) => ({ lift: { chars: "Oo", rows: [0, 12], dy, dx } });
  const MLIT = { v: PALE, Y: "#ffffff", j: GOLD }; // the sun on the mace's head blazing
  const WRATH = { recolor: { O: "#ff6a3a", o: AMBER, e: RAGE, w: "#ffd25a", k: RAGE } };

  // Props.
  const SUNS = [
    ["...r...", ".r.S.r.", "..SWS..", "rSWWWSr", "..SWS..", ".r.S.r.", "...r..."],
    [".r...r.", "...S...", "..SWS..", ".SWWWS.", "..SWS..", "...S...", ".r...r."],
  ];
  const sun = (x, y, k = 0) => pix(x, y, SUNS[k % 2], { r: DEEP, S: SUN, W: WHITE });
  // A ring of light on the ground under him, wide or narrow.
  const SIGIL = (rx, c) => [["ring", 13, 35, rx, Math.max(1, Math.round(rx / 5)), c, true], ["ring", 13, 35, Math.max(2, rx - 3), 1, c, false]];
  // A tome open before him, its pages lit; `turn` lifts a page.
  const TOME = { c: "#6b3a2a", p: "#f4ecd6", l: "#b8a98a", g: GOLD };
  const tome = (x, y, turn) => pix(x, y, turn
    ? ["...p...", "...pp..", "cpplllc", "cplcppc", "cpplppc", "ccccccc"]
    : [".......", "ccc.ccc", "cplcplc", "cppcppc", "cplcplc", "ccccccc"], TOME);
  const chalice = (x, y) => pix(x, y, ["ggggg", "gwwwg", "gdddg", ".ggg.", "..g..", "..g..", ".ggg."], { g: GOLD, d: DEEP, w: "#c83a4a" });
  // A scroll hanging from his far hand, its lines written so far, and the gold initial when it is done.
  const scroll = (n, gilt) => [...pix(14, 14, ["EnnnnnE", ".ppppp.", ".ppppp.", ".ppppp.", ".ppppp.", ".ppppp.", ".ppppp.", "EnnnnnE"], { E: "#6b4a2a", n: "#c8b48a", p: "#f4ecd6" }),
    ["dots", INK, ...[[17, 16], [18, 16], [19, 16], [16, 18], [17, 18], [18, 18], [19, 18], [16, 20], [17, 20]].slice(0, n).flat()],
    ...(gilt ? [["dots", gilt, 15, 15, 16, 15, 15, 16, 16, 16]] : [])];
  const quill = (x, y) => pix(x - 1, y - 4, ["...w", "..ww", ".ww.", "k..."], { w: "#f6f4ee", k: INK });
  // Candles on a little altar, the first n lit; the sun on its front wakes when all are.
  const CANDLE = { o: "#ff8a3a", y: "#ffd25a", w: "#e8e0c8", a: "#8a8494", A: "#5a5468", s: DEEP, S: SUN };
  const altar = (n, gilt) => [
    ...[22, 25, 28, 31].flatMap((x, i) => pix(x, 22, i < n ? [".o.", ".y.", ".w.", ".w."] : ["...", "...", ".w.", ".w."], CANDLE)),
    ...pix(21, 26, ["aaaaaaaaaaaaa", ".AAAA" + (gilt ? "SSS" : "sss") + "AAAA.", ".AAAA" + (gilt ? "S.S" : "s.s") + "AAAA.", ".AA.......AA.", ".AA.......AA.", ".AA.......AA.", ".AA.......AA.", "AAAA.....AAAA", "AAAA.....AAAA", "AAAA.....AAAA"], CANDLE),
  ];
  const taper = (x, y, lit) => pix(x, y - 4, lit ? ["o", "y", "w", "w"] : [".", ".", "w", "w"], CANDLE);
  // Prayer beads in his far hand, the bead he is on lit.
  const BEADS = [[16, 22], [15, 24], [16, 26], [18, 26], [19, 24], [18, 22]];
  const beads = (k) => [["dots", "#8a5a3a", ...BEADS.flat()], ["dots", SUN, ...BEADS[k % BEADS.length]], ["dots", DEEP, 17, 27, 17, 28, 16, 28, 18, 28]];
  // Three heavy tomes.
  const books = pix(5, -5, ["..rrrrrrrrrrrrr.", "..RppppppppppppR", ".gggggggggggggg.", ".Gppppppppppppg.", "bbbbbbbbbbbbbb..", "Bppppppppppppb.."],
    { r: "#8a2a2a", R: "#5a1a1a", g: "#3a6a3a", G: "#244a24", b: "#3a4a8a", B: "#24305a", p: "#f4ecd6" });
  const hill = pix(-4, -2, ["...hhhh..", ".hhhhhhhh", "hhhhhhhhh"], { h: "#4a3a5a" });
  // His beams of light reaching down.
  const rays = (x, y) => [["dots", PALE, x, y, x + 2, y + 2, x + 4, y + 4], ["dots", GOLD, x + 1, y + 3, x + 3, y + 5]];

  // Attack: the column of holy light. He lifts the mace in both hands, the sun on it catches fire, he
  // brings it down pointing at the foe, and a column of light falls on it from the sky.
  ACTIONS[NAME] = [
    P(MC(21, 13, -100, 1), { lean: -1, ms: 220 }),
    P(MC(20, 10, -95, 1), LIT, { lean: -1, recolor: MLIT, fx: [["star", 17, -7]], glow: 1, ms: 220 }),
    P(MC(24, 15, -30, 1), LIT, { recolor: MLIT, vfx: [["arc", 18, 15, 15, -110, -30, PALE, 2]], glow: 1, ms: 60 }),
    P(MC(24, 16, -15, 1), LIT, { lean: 1, recolor: MLIT, vfx: [["pillar", 49, 51, -8, 35], ["ring", 50, 35, 4, 1, PALE, false]], glow: 1, ms: 100 }),
    P(MC(24, 16, -15, 1), LIT, { lean: 1, vfx: [["pillar", 47, 53, -8, 35], ["ring", 50, 35, 9, 2, GOLD, true], ["burst", 50, 30, 6, PALE]], glow: 1, ms: 160 }),
    P(MC(24, 16, -15, 1), { lean: 1, vfx: [["pillar", 49, 51, -8, 35], ["ring", 50, 35, 12, 2, DEEP, true], ["dots", PALE, 44, 26, 56, 24, 47, 18, 53, 14]], ms: 150 }),
    P(MC(23, 18, -50, 1), { vfx: [["puff", 50, 35, 2], ["dots", GOLD, 45, 31, 55, 30]], ms: 200 }),
    { ms: 380 },
  ];

  // Running a command: robes hitched, a quick, short-stepped hurry, the mace carried slanted forward.
  RUN[NAME] = { back: { rows: [33, 35], cols: [4, 10] }, front: { rows: [33, 35], cols: [12, 19] }, hem: [28, 32], top: 33, dust: [7, 15], extra: MC(23, 17, -70) };

  // Idle: he looks up to the sky with a little smile, a glint runs round the halo, he hums a note,
  // shifts the mace, and gives a small nod of blessing to no one.
  IDLE[NAME] = idleOf([
    { head: [1, -1], ms: 300 }, P(LIT, { head: [1, -1], glow: 1, ms: 220 }), { ms: 160 },
    ...[[5, 7], [7, 3], [12, 2], [17, 3]].map(([x, y]) => ({ vfx: [["dots", "#ffffff", x, y]], ms: 110 })),
    { fx: [["note", 22, -3, GOLD]], ms: 300 }, { gear: [0, -1], ms: 180 }, { ms: 260 },
    { head: [0, 1], blink: 1, ms: 220 }, { ms: 300 },
  ]);

  // Done: he calls down the sun. The mace goes up, a ray from the sky strikes its head, a ring of
  // light opens under his feet and he rises in it, the sun on his tabard blazing; light rains, and he
  // lands, mace still high.
  const UP = MC(22, 11, -90);
  DONE[NAME] = [
    P(UP, LIT, { ms: 180 }),
    P(UP, BLAZE, { recolor: MLIT, fx: [["star", 22, -7]], glow: 1, ms: 120 }),
    P(UP, BLAZE, { recolor: MLIT, vfx: [["pillar", 21, 23, -8, -5]], glow: 1, ms: 80 }),
    P(UP, BLAZE, { recolor: { ...MLIT, s: "#ffffff", S: "#ffffff" }, vfx: [["pillar", 21, 23, -8, -4], ["burst", 22, -5, 4, PALE], ...SIGIL(5, GOLD)], glow: 1, ms: 120 }),
    P(UP, BLAZE, { dy: -1, recolor: { s: "#ffffff", S: "#ffffff" }, vfx: [["burst", 22, -5, 3, WHITE], ["burst", 12, 16, 3, PALE], ...SIGIL(9, PALE)], glow: 1, ms: 120 }),
    P(UP, BLAZE, { dy: -3, recolor: { s: "#ffffff", S: "#ffffff" }, vfx: [["burst", 12, 16, 5, PALE], ...SIGIL(12, GOLD)], glow: 1, ms: 160 }),
    P(UP, BLAZE, { dy: -3, recolor: { s: "#ffffff", S: "#ffffff" }, vfx: [["burst", 12, 16, 6, GOLD], ...SIGIL(14, DEEP), ["dots", WHITE, 1, -2, 28, -1, 2, 9, 27, 7]], glow: 1, ms: 200 }),
    P(UP, LIT, { dy: -2, vfx: [...SIGIL(12, DEEP), ["dots", PALE, 2, 5, 27, 6, 4, 15, 26, 14, 0, 21]], glow: 1, ms: 200 }),
    P(UP, LIT, { dy: -1, vfx: [["dots", GOLD, 3, 13, 26, 14, 5, 23, 25, 22, 1, 28]], ms: 200 }),
    P(UP, LIT, { vfx: [["ring", 13, 35, 9, 2, GOLD, true], ["puff", 5, 35, 1], ["puff", 21, 35, 1]], ms: 180 }),
    P(UP, LIT, { fx: [["star", 22, -7]], ms: 600 }),
  ];

  // Sleep: he sits down, the mace laid before him, and the halo slips down over his eyes and dims to
  // an ember that glows with each breath.
  SLEEP[NAME] = [0, 1, 2, 3].map((k) => P(BARE, HALO(2), k % 2 ? DIM : halo(EMBER, "#8a7a5a"), { sink: { by: 5 }, head: [0, 1], band: k % 2 ? 0 : 1, blink: 1,
    fx: k % 2 ? ZZ(12, -2) : Z(12, -2), draw: [["weapon", 12, 35, 0]], ms: 1300 }));

  // Approval: turned to you, mace raised, his halo beats amber like a beacon over a "!".
  APPROVAL[NAME] = [
    P(MCF(...STAND, -90), { ms: 140 }),
    P(MCF(22, 15, -90), halo(AMBER), { dy: -1, fx: [["bang", 13, -7, AMBER]], glow: 1, ms: 300 }),
    P(MCF(22, 15, -90), halo(EMBER), { fx: [["bang", 13, -7, AMBER]], ms: 260 }),
    P(MCF(22, 15, -90), halo(AMBER), { fx: [["bang", 13, -7, AMBER]], glow: 1, ms: 300 }),
    P(MCF(22, 15, -90), halo(EMBER), { blink: 1, fx: [["bang", 13, -7, AMBER]], ms: 260 }),
  ];

  // Search: he holds the mace up like a lamp, its sun lit, and the pool of its light goes over the
  // ground, out and back, until something glints in it.
  const LAMP = (x) => ({ lamp: { x: 27, y: -2, r: 18, c: PALE }, vfx: [["ring", x, 35, 4, 1, PALE, true], ["ring", x, 35, 2, 1, WHITE, true]] });
  SEARCH[NAME] = [
    P(MC(23, 12, -75), LAMP(24), { recolor: MLIT, head: [1, 1], ms: 300 }),
    P(MC(23, 12, -75), LAMP(29), { recolor: MLIT, head: [1, 1], ms: 300 }),
    P(MC(23, 12, -75), LAMP(9), { recolor: MLIT, head: [-1, 1], ms: 300 }),
    P(MC(23, 12, -75), LAMP(4), { recolor: MLIT, head: [-1, 1], blink: 1, ms: 160 }),
    P(MC(23, 12, -75), LAMP(20), { recolor: MLIT, head: [1, 1], ms: 260 }),
    P(MC(23, 12, -75), LAMP(26), { recolor: MLIT, head: [1, 1], fx: [["bang", 13, -7, GOLD]], vfx: [["burst", 26, 34, 2, WHITE]], ms: 420 }),
  ];

  // Fail: he raises the mace for a miracle and it fizzles: the sun on it goes grey and smokes, the halo
  // drops on his head with a clonk, and he sits down hard, the halo crooked.
  const DEAD = { recolor: { v: "#8a8478", Y: "#b0aaa0", j: "#5a5650" } };
  FAIL[NAME] = [
    P(MC(22, 11, -90), LIT, { recolor: MLIT, glow: 1, ms: 220 }),
    P(MC(22, 11, -90), DEAD, { vfx: [["puff", 22, -7, 1]], ms: 160 }),
    P(MC(22, 11, -90), DEAD, DIM, { vfx: [["puff", 23, -9, 2]], ms: 200 }),
    P(MC(22, 12, -90), DEAD, DIM, HALO(3), { fx: [["bang", 13, -6]], ms: 120 }),
    ...SHAKE(P(MC(22, 12, -90), DEAD, DIM, HALO(3)), 4, 70),
    ...DOWN(10, -1, P(BARE, DEAD, DIM, HALO(3, 1), { sink: { by: 5 }, head: [-1, 1], draw: [["weapon", 12, 35, 0]] })),
  ];

  // Hello: turned to you, the mace at his side, he raises his free hand in a blessing; a little sun
  // shows on his palm.
  HELLO[NAME] = [
    P(MCF(...STAND, -90), LHF(4, 10, 1), { ms: 180 }),
    P(MCF(...STAND, -90), LHF(3, 8, 1), LIT, { vfx: [["burst", 3, 6, 2, PALE]], ms: 220 }),
    P(MCF(...STAND, -90), LHF(3, 8, 1), LIT, { vfx: [["dots", WHITE, 3, 6, 1, 4, 5, 4]], glow: 1, ms: 220 }),
    P(MCF(...STAND, -90), LHF(3, 8, 1), { blink: 1, ms: 160 }),
    P(MCF(...STAND, -90), LHF(4, 10, 1), { ms: 260 }), { ms: 400 },
  ];

  // His crew, a small sun chapel on the right of him: Wren, a dove on a stone step, swings the censer
  // and the smoke goes up; two adds Brother Mole in his habit, ringing the bell in its frame; three
  // adds a scarab rolling a little sun along the ground. The subagent clip is Wren arriving.
  const DOVE = { w: "#f6f4ee", W: "#c8c4d4", k: "#1a1014", b: "#e8a0a0" };
  const step = pix(27, 32, ["SSSSSSSSSSS", "sSSSSSSSSSs", "sSSSSSSSSSs", "sssssssssss"], { S: "#8a8494", s: "#5a5468" });
  const dove = (x, y) => pix(x, y, ["...www.....", "..wwwwkbb..", "..wwwww....", ".WwwwwW....", "WWWwwwwW...", "WWWWwwwww..", ".WWWWwwwww.", "..WWWWwww..", "....b.b...."], DOVE);
  const doveFly = (x, y, up) => pix(x, y, up
    ? ["ww.......ww", ".www...www.", "..wwwwwww..", "....wwwwkbb", "....WWW...."]
    : ["....wwwwkbb", "..wWwwwww..", ".wwW...Www.", "ww.......ww"], DOVE);
  // The censer on its chain from Wren's beak, swung to `sw`, smoke over it (none when it is cold).
  const censer = (sw, smoke) => [["trail", 36, 25, 38 + sw, 27, DEEP],
    ...pix(36 + sw, 27, [".ggg.", "gGGGg", "gGWGg", ".ggg.", "..g.."], { g: DEEP, G: GOLD, W: WHITE }),
    ...(smoke ? [["dots", SMOKE, 38 + sw, 26 - smoke, 39 + sw, 24 - smoke, 38 + sw, 22 - smoke], ["dots", "#9a96a6", 40 - sw, 20 - smoke, 39 - sw, 18 - smoke]] : [])];
  const BELL = { b: "#a8702a", B: "#e0a850", h: "#3a2a20" };
  const frame = [...pix(49, 4, ["wwwwwwwwwwwww"], { w: WOOD }), ["dots", "#5a3a22", ...Array.from({ length: 31 }, (_, i) => [50, 5 + i, 60, 5 + i]).flat()]];
  const BELLROWS = ["....h....", "...bBb...", "..bbBBb..", "..bbBBb..", "..bbBBb..", ".bbbBBbb.", "bbbbBBbbb", "....h...."];
  // The bell, swinging to `dir` (-1, 0 or 1): each row leans a little further than the one above.
  const bell = (dir) => pix(51, 5, BELLROWS.map((r, i) => {
    const o = Math.round(i * 0.3) * dir;
    return o > 0 ? ".".repeat(o) + r.slice(0, r.length - o) : o < 0 ? r.slice(-o) + ".".repeat(-o) : r;
  }), BELL);
  const MOLE = { k: "#3a3440", K: "#5a5466", n: "#e8a0a0", H: "#6e4a30", h: "#8a6040" };
  const MOLEROWS = ["...nn....", "..kkkk...", ".kKkkkk..", ".kkkkkkn.", "..kkkk...", ".HHHHHH..", "HHhHHHhH.", "HHhHHHHH.", "HHhHHHHH.", ".HhHHHH..", ".HHHHHH..", ".HhHHHH..", "HHHHHHHH.", ".nn..nn.."];
  // Brother Mole hauling the rope: on a pull he squats a row lower.
  const mole = (pull) => [["trail", 55, 13, 54, 22 + pull, "#c8b48a"], ...pix(51, 22 + pull, pull ? [...MOLEROWS.slice(0, 10), ...MOLEROWS.slice(11)] : MOLEROWS, MOLE)];
  const SCARAB = { S: SUN, W: WHITE, d: DEEP, e: "#2a4a5a", E: "#4a8a9a", h: "#1a2a30", l: "#1a1014" };
  const BALLS = [
    [".SSSS.", "SWWSSS", "SWSSdS", "SSSdSS", "SSdSSS", ".SSSS."],
    [".SSSS.", "SWWSdS", "SWSdSS", "SSdSSS", "SdSSSS", ".SSSS."],
    [".SSdS.", "SWWSSS", "SWSSSS", "SSSSSd", "SSSSdS", ".SSdS."],
    [".SSSS.", "SWWSSS", "SWSSSS", "dSSSSS", "SdSSSS", ".dSSS."],
  ];
  // The scarab, head down to its little sun, legs going, the sun turning.
  const scarab = (k) => [...pix(44, 30, BALLS[k % 4], SCARAB),
    ...pix(38, 31, k % 2 ? ["..ee..", ".eEEe.", "eEEEeh", "eeeeeh", ".l.l.l"] : ["..ee..", ".eEEe.", "eEEEeh", "eeeeeh", "l.l.l."], SCARAB)];
  const chapel = (n, f) => {
    const out = [...step, ...dove(27, 23), ...censer([0, 1, 2, 1][f % 4], 1 + (f % 3))];
    if (n >= 2) out.push(...frame, ...bell([0, 1, 0, -1][f % 4]), ...mole(f % 2));
    if (n === 3) out.push(...scarab(f));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => ({ head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0,
    vfx: chapel(n, f), fx: [...(f === 1 || f === 5 ? [["note", 22, -4, GOLD]] : []), ...(n >= 2 && f % 2 ? [["note", 58, -4, DEEP]] : [])], ms: 220 })) });

  UNIQUE[NAME] = {
    // Thinking: he prays, hands together and eyes shut; the halo warms by steps and motes of light rise.
    think: { loop: true, frames: [0, 1, 2, 3].map((k) => P(BARE, LH(18, 17), RH(19, 16), [{}, halo(GOLD), LIT, BLAZE][k], {
      head: [1, 1], blink: 1, glow: k > 1 ? 1 : 0, vfx: [["dots", PALE, ...[[20, 12], [18, 8], [21, 4], [19, 0]].slice(0, k + 1).flat()]], ms: k === 3 ? 600 : 380 }))
      .concat([P(BARE, LH(18, 17), RH(19, 16), { head: [1, 1], ms: 160 })]) },
    // Reading: a tome held open in both hands; he reads down the page and turns it, and it glows.
    read: { loop: true, frames: [
      P(BARE, LH(16, 18), RH(21, 18), { head: [1, 1], vfx: tome(15, 13), ms: 700 }),
      P(BARE, LH(16, 18), RH(21, 18), { head: [1, 2], vfx: tome(15, 13), ms: 700 }),
      P(BARE, LH(16, 18), RH(20, 14), { head: [1, 1], vfx: tome(15, 13, 1), ms: 180 }),
      P(BARE, LH(16, 18), RH(21, 18), LIT, { head: [1, 1], vfx: [...tome(15, 13), ["dots", PALE, 16, 15, 20, 15]], glow: 1, ms: 300 }),
      P(BARE, LH(16, 18), RH(21, 18), { head: [1, 1], blink: 1, vfx: tome(15, 13), ms: 140 }),
    ] },
    // Asking: he tilts his head one way and the other, and the halo slides with it, over a "?".
    question: { loop: true, frames: [
      P(HALO(0, 1), { head: [1, 0], fx: [["ask", 13, -7, GOLD]], ms: 420 }),
      { head: [1, 0], fx: [["ask", 13, -8, PALE]], ms: 260 },
      P(HALO(0, -1), { head: [-1, 0], fx: [["ask", 13, -7, GOLD]], ms: 420 }),
      { head: [-1, 0], blink: 1, fx: [["ask", 13, -8, PALE]], ms: 140 },
    ] },
    // Listening: turned to you, he leans to the sound; it comes in as rings and the halo answers each.
    listen: { loop: true, frames: [
      { vfx: [["arc", 31, 9, 6, 140, 220, GOLD, 1]], ms: 240 },
      P(LIT, { lean: 1, vfx: [["arc", 31, 9, 6, 140, 220, GOLD, 1], ["arc", 31, 9, 3, 145, 215, PALE, 1]], ms: 240 }),
      P(LIT, { lean: 1, vfx: [["arc", 31, 9, 3, 145, 215, PALE, 1]], glow: 1, ms: 500 }),
      { blink: 1, ms: 120 },
    ].map((f) => P(MCF(...STAND, -90), f)) },
    // Speaking: turned to you, he preaches, his free hand marking every word, the words going out gold.
    speak: { loop: true, frames: [
      P(LHF(4, 9, 1), { fx: [["talk", 21, -5, GOLD]], ms: 200 }),
      P(LHF(5, 12), LIT, { band: 1, fx: [["talk", 21, -5, PALE]], glow: 1, ms: 160 }),
      P(LHF(4, 9, 1), { fx: [["talk", 21, -5, GOLD]], ms: 200 }),
      P(LHF(6, 14), { blink: 1, ms: 120 }), P(LHF(6, 14), { ms: 320 }),
    ].map((f) => P(MCF(...STAND, -90), f)) },
    // Dancing: a festival step, side to side, twirling the mace over his head; the halo bounces and
    // the notes are gold.
    dance: { loop: true, frames: [-90, 0, 90, 180].map((a, k) => P(MC(16, 6, a), k % 2 ? HALO(-1) : {}, { dx: [-1, 0, 1, 0][k], lean: [-1, 0, 1, 0][k],
      vfx: [["arc", 16, 6, 12, a - 70, a - 10, GOLD, 1]], fx: [["note", k < 2 ? 3 : 24, -4, GOLD]], ms: 180 })) },
    // Swallowing (a dropped file): he blesses it, drinks it from a golden chalice, head back, and the
    // halo glows for it.
    swallow: { loop: false, frames: [
      P(BARE, RH(21, 18), { vfx: [...chalice(19, 12), ["dots", WHITE, 21, 10]], ms: 260 }),
      P(BARE, RH(22, 12), { head: [0, -1], vfx: chalice(20, 6), ms: 200 }),
      P(BARE, RH(22, 10), { head: [0, -1], band: 1, vfx: chalice(20, 4), ms: 260 }),
      P(BARE, RH(22, 12), LIT, { head: [0, -1], vfx: chalice(20, 6), glow: 1, ms: 200 }),
      P(BARE, RH(21, 18), { blink: 1, vfx: chalice(19, 12), ms: 160 }), { ms: 500 },
    ] },
    // Preening: he polishes the halo with his sleeve; a shine runs round the ring.
    preen: { loop: false, frames: [
      P(BARE, RH(19, 8), { head: [-1, 0], ms: 240 }),
      P(BARE, RH(19, 5), { head: [-1, 0], vfx: [["dots", "#ffffff", 19, 5]], ms: 140 }),
      P(BARE, RH(19, 8), { head: [-1, 0], vfx: [["dots", "#ffffff", 17, 3]], ms: 140 }),
      P(BARE, RH(19, 5), { head: [-1, 0], vfx: [["dots", "#ffffff", 12, 2]], ms: 140 }),
      P(BARE, RH(19, 8), { vfx: [["dots", "#ffffff", 7, 3]], ms: 140 }),
      P(LIT, { vfx: [["dots", "#ffffff", 5, 7, 6, 11]], glow: 1, ms: 220 }),
      { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Startled: he jumps, the halo flashes white and rings out, and he lands blinking.
    startle: { loop: false, frames: [
      P(BLAZE, { dy: -3, fx: [["bang", 22, -7]], vfx: [["ring", 12, 7, 9, 7, PALE, false]], glow: 1, ms: 120 }),
      P(BLAZE, { dy: -2, fx: [["bang", 22, -7]], vfx: [["ring", 12, 7, 11, 9, GOLD, false]], glow: 1, ms: 120 }),
      P(LIT, { fx: [["bang", 22, -7]], ms: 110 }),
      { band: 1, ms: 120 }, { ms: 300 }, { blink: 1, ms: 110 }, { ms: 300 },
    ] },
    // Basking: turned to you, arms open to the risen sun, eyes shut; its rays reach him and the sun on
    // his tabard shines back.
    sun: { loop: true, frames: [0, 1].map((k) => P(FRONT, LHF(4, 6, 1), RHF(23, 6, 1), k ? BLAZE : LIT, { head: [0, -1], blink: 1, band: k, glow: 1,
      recolor: { s: "#ffffff", S: "#ffffff" }, vfx: [...sun(-1, -7, k), ...rays(6, -2 + k)], ms: 700 })) },
    // Threatening: wrath. The mace points at you, the halo burns red, the eyes too, and he trembles.
    threat: { loop: true, frames: [
      P(MC(22, 15, -55, 1), WRATH, { lean: 1, glow: 1, ms: 420 }),
      P(MC(22, 15, -55, 1), WRATH, { lean: 1, dx: 1, fx: [["vein", 21, -4]], glow: 1, ms: 80 }),
      P(MC(22, 15, -55, 1), WRATH, { lean: 1, dx: -1, fx: [["vein", 21, -4]], glow: 1, ms: 80 }),
      P(MC(22, 15, -55, 1), WRATH, { lean: 1, vfx: [["burst", 32, 1, 2, "#ff6a3a"]], glow: 1, ms: 300 }),
    ] },
    // Gaping: struck by a vision, he looks up open-eyed into a beam of light from above.
    gape: { loop: true, frames: [
      P(BLAZE, { head: [0, -1], lean: -1, vfx: [["pillar", 11, 15, -8, 2]], recolor: { k: "#ffffff" }, glow: 1, ms: 600 }),
      P(LIT, { head: [0, -1], lean: -1, vfx: [["pillar", 12, 14, -8, 2]], recolor: { k: "#ffffff" }, glow: 1, ms: 400 }),
      { head: [0, -1], lean: -1, blink: 1, vfx: [["pillar", 12, 14, -8, 1]], ms: 120 },
      { lean: -1, ms: 400 },
    ] },
    // Flying (his take-off; the change into the bird is shared): rings of light lift him, the halo
    // lit, and he rises as if the sun had called.
    fly: { loop: true, frames: [
      P(LIT, { vfx: [["ring", 13, 35, 8, 2, PALE, true]], glow: 1, ms: 200 }),
      P(BLAZE, { dy: -3, vfx: [["ring", 13, 35, 8, 2, GOLD, true], ["ring", 13, 34, 6, 1, PALE, true]], glow: 1, ms: 220 }),
      P(BLAZE, { dy: -6, vfx: [["ring", 13, 35, 6, 1, DEEP, true], ["ring", 13, 32, 7, 2, PALE, true], ["dots", PALE, 4, 31, 22, 29]], glow: 1, ms: 400 }),
      P(LIT, { dy: -5, vfx: [["dots", GOLD, 4, 25, 22, 23, 13, 34]], ms: 260 }),
      { dy: -3, vfx: [["dots", DEEP, 5, 31, 21, 32]], ms: 260 },
      { dy: -1, ms: 220 }, { band: 1, vfx: [["ring", 13, 35, 7, 1, GOLD, true]], ms: 200 }, { ms: 500 },
    ] },
    // Editing: he writes on a scroll with a quill, line by line, and gilds the first letter when it is
    // done.
    edit: { loop: true, frames: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
      const [x, y] = [[17, 16], [18, 16], [19, 16], [16, 18], [17, 18], [18, 18], [19, 18], [16, 20], [17, 20]][n - 1];
      return P(BARE, LH(15, 14), RH(x + 2, y + 2), { head: [1, 1], vfx: [...scroll(n, n === 9 ? WHITE : n > 6 ? GOLD : null), ...quill(x + 2, y + 2)], glow: n === 9 ? 1 : 0, ms: n === 9 ? 500 : 160 });
    }) },
    // Planning: he lights the candles on a little altar one by one with a taper, and when all four
    // burn, the sun on the altar wakes.
    plan: { loop: true, frames: [
      ...[0, 1, 2, 3].map((k) => P(BARE, RH(23 + k * 3, 21), { head: [1, 2], vfx: [...altar(k), ...taper(23 + k * 3, 21, 1)],
        lamp: { x: 23 + k * 3, y: 21, r: 8 + k, c: "#ffb050" }, ms: 300 })),
      P(BARE, LIT, { head: [1, 1], vfx: altar(4, 1), lamp: { x: 27, y: 22, r: 12, c: "#ffb050" }, glow: 1, ms: 600 }),
    ] },
    // A helper sent: he lifts his hand and calls, and Wren the dove flies in, lands on her step and
    // takes up the censer. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      P(LH(18, 8, 1), LIT, { vfx: [...step, ...censer(0, 0), ["burst", 18, 6, 2, PALE]], glow: 1, ms: 260 }),
      ...[[54, 0], [46, 6], [38, 12], [31, 18]].map(([x, y], k) => ({ head: [1, k < 2 ? -1 : 0], vfx: [...step, ...censer(0, 0), ...doveFly(x, y, k % 2)], ms: 140 })),
      { head: [1, 0], vfx: [...step, ...censer(0, 0), ...dove(27, 23)], ms: 240 },
      { head: [1, 0], vfx: [...step, ...censer(2, 1), ...dove(27, 23)], ms: 260 },
      { head: [1, 1], vfx: [...step, ...censer(4, 2), ...dove(27, 23)], fx: [["note", 22, -4, GOLD]], ms: 400 },
    ] },
    // The web: a prayer goes up as a column of light; the answer comes back down and the halo flares.
    web: { loop: true, frames: [
      P(LIT, { head: [0, -1], blink: 1, ms: 260 }),
      P(LIT, { head: [0, -1], blink: 1, vfx: [["pillar", 11, 14, -8, 2]], lamp: { x: 12, y: -4, r: 8, c: PALE }, ms: 160 }),
      P(LIT, { head: [0, -1], blink: 1, vfx: [["pillar", 12, 13, -8, 0]], ms: 160 }),
      { head: [0, -1], vfx: [["dots", PALE, 12, -7, 13, -5, 12, -3]], ms: 200 },
      P(BLAZE, { recolor: { s: "#ffffff", S: "#ffffff" }, glow: 1, fx: [["star", 4, -4, PALE], ["star", 21, -3, PALE]], lamp: { x: 12, y: 3, r: 12, c: PALE }, ms: 360 }),
      { ms: 240 },
    ] },

    // Context nearly full: turned to you, he holds three great tomes over his head; his knees give,
    // sweat flies, and he sinks under them.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => P(FRONT, LHF(6, 2 + (n > 1 ? 1 : 0), 1), RHF(21, 2 + (n > 1 ? 1 : 0), 1), {
      vfx: [...books, ...(n > 1 ? [["dots", SWEAT, 2, 8, 25, 7]] : [])], ...(n > 1 ? { sink: { by: n - 1 }, band: 1 } : {}), dx: n === 3 ? 1 : 0, ms: n === 3 ? 500 : 360 })) },
    // A tool failed and the job goes on: he treads on his own hem, lurches, catches himself on the mace,
    // looks back at the robe, and walks on.
    stumble: { loop: false, frames: [
      { legs: [{ rows: [33, 35], cols: [12, 19], dx: 1 }], ms: 140 },
      P(MC(25, 21, -70), { lean: 2, head: [2, 1], fx: [["bang", 13, -7]], vfx: [["puff", 18, 33, 1]], ms: 120 }),
      P(MC(25, 22, -70), { lean: 1, sink: { by: 1 }, head: [1, 1], ms: 220 }),
      P(MC(24, 21, -80), { head: [-1, 1], ms: 240 }),
      { blink: 1, ms: 140 }, { ms: 400 },
    ] },
    // Before he sleeps: a long stretch with the mace held across over his head, and the halo droops.
    yawn: { loop: false, frames: [
      { ms: 160 },
      P(MC(17, 5, 0, 1), { head: [0, -1], lean: -1, blink: 1, ms: 600 }),
      P(MC(17, 4, 0, 1), { head: [0, -1], lean: -1, blink: 1, vfx: [["puff", 23, 7, 1]], ms: 300 }),
      P(DIM, HALO(1), { blink: 1, ms: 300 }),
      P(DIM, HALO(2), { head: [0, 1], band: 1, blink: 1, ms: 900 }),
    ] },
    // The user stopped him: turned to you, he sets the mace down hard and raises his open palm; it shines.
    stopped: { loop: false, frames: [
      P(MCF(22, 16, -90), { ms: 160 }),
      P(MCF(...STAND, -90), { vfx: [["puff", 22, 35, 1]], fx: [["bang", 13, -7]], ms: 220 }),
      P(MCF(...STAND, -90), LHF(4, 10, 1), { vfx: [["ring", 4, 9, 3, 3, PALE, false]], glow: 1, ms: 400 }),
      P(MCF(...STAND, -90), LHF(4, 10, 1), { head: [0, 1], ms: 260 }),
      P(MCF(...STAND, -90), LHF(4, 10, 1), { ms: 500 }),
      P(MCF(...STAND, -90), { ms: 700 }),
    ] },
    // Out of turns until the plan resets: he waits as the sun crosses the sky, counting his prayer
    // beads in his free hand, one bead for each step it takes.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(LH(17, 20), {
      head: [1, k < 3 ? -1 : 0], blink: k === 5 ? 1 : 0, vfx: [...sun(-2 + k * 5, Math.round(-7 + Math.abs(k - 2.5)), k), ...beads(k)], ms: 380 })) },
    // The checks passed: turned to you, he thrusts the mace up and the sky answers with bursts of light.
    celebrate: { loop: false, frames: [
      P(MCF(...STAND, -90), { ms: 120 }),
      P(MCF(22, 12, -90), LHF(3, 8, 1), LIT, { dy: -1, recolor: MLIT, ms: 160 }),
      P(MCF(22, 12, -90), LHF(3, 8, 1), BLAZE, { head: [0, -1], blink: 1, recolor: MLIT, vfx: [["burst", 4, -4, 5, PALE]], glow: 1, fx: [["note", 26, -5, GOLD]], ms: 200 }),
      P(MCF(22, 12, -90), LHF(3, 8, 1), BLAZE, { head: [0, -1], blink: 1, recolor: MLIT, vfx: [["burst", 4, -4, 7, GOLD], ["burst", 27, 0, 4, PALE], ["dots", WHITE, 12, -8, 18, -7, 30, -8]], glow: 1, fx: [["note", 29, -8, PALE]], ms: 220 }),
      P(MCF(22, 14, -90), LHF(4, 10, 1), LIT, { vfx: [["burst", 27, 0, 6, DEEP], ["dots", GOLD, 14, -3, 28, -2, 9, -1]], fx: [["star", 15, -8, GREEN]], ms: 260 }),
      P(MCF(...STAND, -90), { ms: 400 }),
    ] },
    // The checks failed: sirens. He switches his halo off so no one can see him, folds his hands and
    // whistles, all innocence, his eyes sliding from one light to the other.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(k ? P(DARK, { head: [k % 2 ? 1 : -1, 0], fx: k % 3 === 1 ? [["note", 22, -4, "#8a8494"]] : [] }) : { head: [1, -1], fx: [["bang", 13, -8, SIREN]] },
      { vfx: [["dots", k % 2 ? SIREN : COP, 2, 2, 3, 2, 2, 3, 3, 3], ["dots", k % 2 ? COP : SIREN, 28, 2, 29, 2, 28, 3, 29, 3]], ms: 200 })) },
    // An answer about to run out of time: turned to you, he points at the sun going down behind the
    // hill and taps his foot.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => P(MCF(...STAND, -90), LHF(3, 8, 1), { legs: k % 2 ? [{ rows: [34, 35], cols: [7, 11], dy: -1 }] : [],
      vfx: [...sun(-3, -6 + k, k), ...hill], fx: [B(27, -8)], ms: 220 })) },
    // His chapel at work beside him: Wren, then Brother Mole, then the scarab.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };
}
