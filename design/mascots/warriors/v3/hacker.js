// Era V. The Neon Hacker's own clips: nearly all of him happens on the hologram in front of his beak.
// Its screen shows what he feels (a check, an error, a skull, a flowchart) while he barely moves.
{
  const NAME = "Neon Hacker";
  const { CY, CY2, CYD, DEEP, MAG, RED, GREEN, WHITE, INK, P, hand, bang, bits, check } = TK;
  const MAGD = "#3a0e34";

  // The free near hand, drawn from the hood's shoulder (his far one stays on the deck).
  const LH = (x, y) => hand(8, 11, x, y, "hoodieArm", "slate");
  // The hologram redrawn from five rows of five: its own frame, its own picture.
  const COL = { S: CYD, ".": DEEP, c: CY, w: CY2, m: MAG, r: RED, g: GREEN, M: MAGD };
  const SCREEN = (rows, frame = "S", extra = {}) => ({
    drop: { chars: "Sls", rows: [8, 14], cols: [23, 29] },
    vfx: pix(23, 8, [frame.repeat(7), ...rows.map((r) => frame + r + frame), frame.repeat(7)], { ...COL, ...extra }),
  });
  const TYPE = (k) => ({ gear: [0, k % 2], recolor: { k: k % 2 ? CY : CYD } });
  const NEON = (c) => ({ recolor: { m: c, c } });
  const LENS = (c) => ({ recolor: { g: c } });

  // Attack: he types, and a stream of bits leaves the screen for a window far off; it cracks.
  const target = (f, inner) => pix(50, 6, [f.repeat(7), f + inner[0] + f, f + inner[1] + f, f + inner[2] + f, f.repeat(7)], COL);
  ACTIONS[NAME] = [
    P(TYPE(1), SCREEN(["cc.c.", ".ccc.", "c.cc.", ".c.cc", "cc..."]), { vfx: target("r", ["rrrrr", "r...r", "rrrrr"]), ms: 120 }),
    P(TYPE(0), SCREEN([".ccc.", "c.cc.", ".c.cc", "cc...", "c.cc."]), { vfx: [...target("r", ["rrrrr", "r...r", "rrrrr"]), ...bits(31, 11, 40, 9)], ms: 90 }),
    P(TYPE(1), SCREEN(["c.cc.", ".c.cc", "cc...", "c.cc.", ".ccc."]), { vfx: [...target("r", ["rrrrr", "r...r", "rrrrr"]), ...bits(31, 11, 49, 8, 1)], ms: 90 }),
    P(TYPE(0), SCREEN(["wwwww", "w...w", "w.w.w", "w...w", "wwwww"]), { vfx: [...target("m", ["m.m.m", ".mmm.", "m.m.m"]), ...bits(36, 10, 49, 8)], lamp: { x: 53, y: 8, r: 8, c: MAG }, ms: 110 }),
    P(SCREEN(["wwwww", "w...w", "w.w.w", "w...w", "wwwww"]), { vfx: [...target("M", ["m...m", ".m.m.", "..m.."]), ["dots", MAG, 49, 4, 58, 5, 48, 12, 57, 13]], ms: 140 }),
    P(SCREEN(["....g", "...g.", "g.g..", ".g...", "....."]), { vfx: [["dots", MAG, 52, 9, 54, 10, 55, 8], ["dots", MAGD, 51, 12, 56, 13]], ...LENS(CY2), ms: 260 }),
    P(SCREEN(["....g", "...g.", "g.g..", ".g...", "....."]), { blink: 1, ms: 200 }),
  ];

  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 12] }, front: { rows: [27, 35], cols: [13, 21] }, top: 20, dust: [7, 17], extra: LH(11, 17) };

  // Done: the screen shows a green check and he sits back.
  const CHECK = SCREEN(["....g", "...g.", "g.g..", ".g...", "....."]);
  DONE[NAME] = [
    P(TYPE(1), { ms: 120 }),
    P(TYPE(0), { gear: [0, 1], ms: 120 }),
    P(CHECK, { lamp: { x: 26, y: 11, r: 8, c: GREEN }, ms: 200 }),
    P(CHECK, { head: [-1, 0], fx: [["star", 30, 4, GREEN]], ms: 300 }),
    P(CHECK, { head: [-1, 0], blink: 1, ms: 160 }),
    P(CHECK, { head: [-1, 0], ms: 400 }),
  ];

  // Sleep: the hood droops, the screen saver drifts a dot about.
  SLEEP[NAME] = [
    P(SCREEN([".....", ".c...", ".....", ".....", "....."]), { head: [0, 1], blink: 1, fx: [["zs", 22, -4, CYD]], ms: 1400 }),
    P(SCREEN([".....", ".....", ".....", "...c.", "....."]), { head: [0, 1], blink: 1, fx: [["zs", 22, -4, CYD], ["z", 25, -9, CY]], ms: 1400 }),
    P(SCREEN([".....", ".....", "..c..", ".....", "....."]), { head: [0, 1], blink: 1, ms: 700 }),
  ];

  // Approval: the screen flashes a red warning with its "!".
  const WARN = (f) => SCREEN(["..r..", "..r..", "..r..", ".....", "..r.."], f);
  APPROVAL[NAME] = [
    P(WARN("r"), { vfx: [bang(26, -8, RED)], lamp: { x: 26, y: 11, r: 8, c: RED }, ms: 220 }),
    P(WARN("S"), { vfx: [bang(26, -8, MAG)], ms: 220 }),
    P(WARN("r"), { vfx: [bang(26, -8, RED)], lamp: { x: 26, y: 11, r: 8, c: RED }, ms: 220 }),
    P(WARN("S"), { blink: 1, vfx: [bang(26, -8, MAG)], ms: 160 }),
  ];

  // Search: a magnifier crosses the screen while results scroll under it.
  SEARCH[NAME] = [
    P(TYPE(1), SCREEN(["ww...", "ww...", "..c.c", "c.c..", ".c.cc"]), { head: [1, 0], ms: 200 }),
    P(TYPE(0), SCREEN(["..ww.", "..ww.", "...c.", "c.c.c", "..c.."]), { head: [1, 0], ms: 200 }),
    P(TYPE(1), SCREEN([".c.c.", "...ww", "...ww", "c....", ".c.c."]), { head: [1, 1], ms: 200 }),
    P(TYPE(0), SCREEN(["c.c..", ".c...", "ww..c", "ww.c.", "....c"]), { head: [1, 1], ms: 200 }),
    P(SCREEN(["..g..", ".ggg.", "..g..", ".....", "ggggg"]), { head: [1, 0], fx: [["bang", 18, -6, GREEN]], ms: 380 }),
  ];

  // Fail: the screen throws a red X in static and he drops his face into his hand.
  const ERR = (a) => SCREEN(a ? ["r...r", ".r.r.", "..r..", ".r.r.", "r...r"] : ["rm..r", ".r.rm", "m.r..", ".rmr.", "r..mr"], "r");
  FAIL[NAME] = [
    P(ERR(0), { ms: 100 }),
    P(ERR(1), { head: [1, 0], ms: 120 }),
    P(ERR(0), { ms: 100 }),
    P(ERR(1), LH(17, 4), { head: [0, 1], band: 1, ms: 500 }),
    P(ERR(1), LH(17, 4), { head: [0, 2], band: 1, blink: 1, ms: 700 }),
  ];

  // Hello: a smiley on the screen and a wave.
  const SMILE = SCREEN([".....", ".c.c.", ".....", "c...c", ".ccc."]);
  HELLO[NAME] = [
    P(SMILE, LH(5, 5), { head: [1, 0], ms: 180 }),
    P(SMILE, LH(3, 4), { head: [1, 0], ms: 180 }),
    P(SMILE, LH(5, 5), { head: [1, 0], ms: 180 }),
    P(SMILE, LH(3, 4), { head: [1, 0], ...LENS(CY2), ms: 180 }),
    { ms: 400 },
  ];

  const dotsRow = (n) => SCREEN([".....", ".....", ["....."][0].split("").map((c, i) => (i % 2 === 0 && i / 2 < n ? "c" : ".")).join(""), ".....", "....."]);
  const can = (x, y) => [["dots", MAG, x, y, x + 1, y, x, y + 1, x + 1, y + 1, x, y + 2, x + 1, y + 2], ["dots", CY, x, y + 1]];
  const bubble = (x, y, c) => pix(x, y, ["ccc", "c.c", "ccc", "c.."], { c, ".": DEEP });
  const ghost = (x, y) => pix(x, y, [".c.", "cwc", "c.c"], { c: CY, w: DEEP });

  UNIQUE[NAME] = {
    // Thinking: chin on hand, the screen counting "..." while it works it out.
    think: { loop: true, frames: [0, 1, 2, 3].map((n) => P(dotsRow(n), LH(19, 9), { head: [0, n === 3 ? -1 : 0], ms: 260 })) },
    // Reading: the lines scroll up the screen and he leans in to them.
    read: { loop: true, frames: [
      P(SCREEN(["cc.cc", "ccc..", ".....", "c.ccc", "cc.c."]), { head: [1, 1], ms: 300 }),
      P(SCREEN(["ccc..", ".....", "c.ccc", "cc.c.", "ccc.c"]), { head: [1, 1], ms: 300 }),
      P(SCREEN([".....", "c.ccc", "cc.c.", "ccc.c", "cc..."]), { head: [1, 1], ms: 300 }),
      P(SCREEN(["c.ccc", "cc.c.", "ccc.c", "cc...", "....."]), { head: [1, 1], blink: 1, ms: 160 }),
    ] },
    // Asking: a big magenta "?" on the screen.
    question: { loop: true, frames: [
      P(SCREEN([".mmm.", "...m.", "..m..", ".....", "..m.."]), { head: [1, -1], ms: 400 }),
      P(SCREEN([".mmm.", "...m.", "..m..", ".....", "....."]), { head: [1, -1], ms: 200 }),
      P(SCREEN([".mmm.", "...m.", "..m..", ".....", "..m.."]), { head: [1, -1], blink: 1, ms: 160 }),
    ] },
    // Listening: the bars of a song on the screen, the headphone cord lit, his head nodding.
    listen: { loop: true, frames: [
      P(SCREEN([".....", "...c.", ".c.c.", ".ccc.", "ccccc"]), NEON(CY), { ms: 200 }),
      P(SCREEN(["..c..", "..c..", "c.cc.", "c.ccc", "ccccc"]), { head: [0, 1], ms: 200 }),
      P(SCREEN([".....", "c....", "c..c.", "cc.cc", "ccccc"]), NEON(CY), { ms: 200 }),
      P(SCREEN([".c...", ".c.c.", ".ccc.", "cccc.", "ccccc"]), { head: [0, 1], ms: 200 }),
    ] },
    // Speaking: little chat bubbles pop up out of the screen, one after another.
    speak: { loop: true, frames: [
      P(TYPE(1), { vfx: bubble(28, 3, CY), ms: 160 }),
      P(TYPE(0), { vfx: [...bubble(28, 1, CYD), ...bubble(24, 2, MAG)], ms: 160 }),
      P(TYPE(1), { vfx: [...bubble(28, -2, CYD), ...bubble(24, 0, MAG), ...bubble(30, 3, CY)], ms: 160 }),
      { ms: 300 },
    ] },
    // Dancing: the neon trim flips colour on the beat and the screen bounces with it.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => P(
      SCREEN(k % 2 ? ["m...m", ".m.m.", "..m..", ".m.m.", "m...m"] : ["..c..", ".c.c.", "c...c", ".c.c.", "..c.."]),
      NEON(k % 2 ? CY : MAG), { head: [0, k % 2], dx: [0, 1, 0, -1][k], fx: k === 1 ? [["note", 22, -6, MAG]] : [], ms: 200 },
    )) },
    // Swallowing: a magenta energy drink, the glasses lighting up after.
    swallow: { loop: false, frames: [
      P(LH(18, 10), { vfx: can(19, 7), ms: 240 }),
      P(LH(19, 7), { head: [0, -1], vfx: can(20, 4), ms: 400 }),
      P(LH(18, 10), { vfx: can(19, 7), ms: 200 }),
      { ...LENS(MAG), fx: [["spark", 19, 1, MAG]], ms: 200 },
      { ...LENS(CY2), ms: 400 },
    ] },
    // Preening: he pushes the glasses up the beak with one finger; the lens catches the light.
    preen: { loop: false, frames: [
      P(LH(18, 6), { ms: 180 }),
      P(LH(18, 5), { head: [0, -1], ms: 180 }),
      P(LH(18, 5), { head: [0, -1], ...LENS(CY2), fx: [["star", 21, 1, WHITE]], ms: 300 }),
      { ms: 400 },
    ] },
    // Startled: the screen crashes into noise and he jerks back from it.
    startle: { loop: false, frames: [
      P(SCREEN(["mc.mc", ".mcm.", "cm.cm", "m.cmc", ".cm.m"], "m"), { dy: -2, dx: -1, vfx: [bang(20, -8, MAG)], ms: 120 }),
      P(SCREEN(["c.mcm", "mc.c.", ".mcm.", "cm.mc", "m.c.m"], "m"), { dy: -1, dx: -1, vfx: [bang(20, -8, CY)], ms: 140 }),
      P(SCREEN([".....", ".....", "ccccc", ".....", "....."]), { ms: 200 }),
      { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Basking: the screen turned all the way up, its glow on his face, eyes shut.
    sun: { loop: true, frames: [
      P(SCREEN(["wwwww", "wcwcw", "wwwww", "wcwcw", "wwwww"], "c"), { head: [-1, -1], blink: 1, lamp: { x: 26, y: 11, r: 12, c: CY2 }, ms: 700 }),
      P(SCREEN(["wwwww", "wcwcw", "wwwww", "wcwcw", "wwwww"], "c"), { head: [-1, -1], blink: 1, lamp: { x: 26, y: 11, r: 14, c: CY2 }, ms: 700 }),
    ] },
    // Threatening: the glasses go magenta and a skull grins on the screen.
    threat: { loop: true, frames: [
      P(SCREEN([".mmm.", "m.m.m", "mmmmm", ".m.m.", "....."], "r"), LENS(MAG), { lamp: { x: 26, y: 11, r: 8, c: MAG }, ms: 300 }),
      P(SCREEN([".mmm.", "m.m.m", "mmmmm", ".m.m.", ".m.m."], "r"), LENS(MAG), { fx: [["vein", 18, -7, RED]], ms: 300 }),
    ] },
    // Gaping: a yawn, the screen fogging over with "z"s.
    gape: { loop: true, frames: [
      P(SCREEN(["ccc..", "..c..", ".c...", "ccc..", "....."]), { head: [0, -1], blink: 1, ms: 300 }),
      P(SCREEN(["ccc..", "..c..", ".c...", "ccc..", "....."]), { head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [20, 26], dy: 1 }], vfx: [["dots", INK, 20, 6, 21, 6, 22, 6]], ms: 500 }),
      P(SCREEN(["..ccc", "...c.", "..c..", "..ccc", "....."]), { blink: 1, ms: 300 }),
      { ms: 400 },
    ] },
    // Taking off: on the thrusters, the bits streaming off him.
    fly: { loop: true, frames: TK.rise([9, 15], bits(4, 30, 20, 34)) },
    // Editing: a diff writes itself, green lines in and red lines out.
    edit: { loop: true, frames: [
      P(TYPE(1), SCREEN(["gggg.", ".....", ".....", ".....", "....."]), { head: [1, 1], ms: 200 }),
      P(TYPE(0), SCREEN(["gggg.", "rrr..", ".....", ".....", "....."]), { head: [1, 1], ms: 200 }),
      P(TYPE(1), SCREEN(["gggg.", "rrr..", "ggggg", ".....", "....."]), { head: [1, 1], ms: 200 }),
      P(TYPE(0), SCREEN(["gggg.", "rrr..", "ggggg", "gg...", "rrrr."]), { head: [1, 1], ms: 360 }),
    ] },
    // Planning: a flowchart builds on the screen, box by box.
    plan: { loop: true, frames: [
      P(SCREEN(["ww...", ".....", ".....", ".....", "....."]), { head: [1, 1], ms: 260 }),
      P(SCREEN(["ww...", ".c...", "ww...", ".....", "....."]), { head: [1, 1], ms: 260 }),
      P(SCREEN(["ww...", ".c...", "wwcww", ".c...", "....."]), { head: [1, 1], ms: 260 }),
      P(SCREEN(["ww...", ".c...", "wwcww", ".c..c", "ww.gg"]), { head: [1, 1], ms: 420 }),
      P(SCREEN(["ww...", ".c...", "wwcww", ".c..c", "ww.gg"]), { head: [1, 1], blink: 1, ms: 200 }),
    ] },
    // A helper: a little program jumps out of the screen and runs off on an errand.
    subagent: { loop: true, frames: [
      P(TYPE(1), SCREEN([".....", ".c.c.", ".ccc.", ".c.c.", "....."]), { ms: 220 }),
      P(SCREEN([".....", ".....", ".....", ".....", "....."]), { vfx: ghost(27, 16), ms: 140 }),
      { vfx: ghost(24, 22), ms: 140 },
      { vfx: ghost(22, 29), ms: 140 },
      { vfx: ghost(27, 32), ms: 140 },
      { vfx: ghost(31, 32), ms: 140 },
      { head: [1, 0], ms: 300 },
    ] },
    // The web: the signal goes up off the screen in arcs, and packets come back down into it.
    web: { loop: true, frames: [
      P(TYPE(1), { vfx: [["arc", 26, 8, 3, 220, 320, CY, 1]], ms: 160 }),
      P(TYPE(0), { vfx: [["arc", 26, 8, 5, 220, 320, CYD, 1], ["arc", 26, 8, 3, 220, 320, CY, 1]], ms: 160 }),
      P(TYPE(1), { vfx: [["arc", 26, 8, 7, 220, 320, CYD, 1]], ms: 160 }),
      P(SCREEN(["..c..", ".....", ".....", ".....", "....."]), { vfx: bits(26, -4, 26, 6), ms: 160 }),
      P(SCREEN([".....", "c.c.c", "c.c.c", ".....", "....."]), { vfx: bits(27, -4, 27, 6, 1), ms: 160 }),
      P(SCREEN(["ccccc", "c.c.c", "c.c.c", "ccccc", "....."]), { ...LENS(CY2), ms: 300 }),
    ] },
  };

  BIRDS[NAME] = TK.bird("gyps-tenuirostris");
  HEADS[NAME] = { rows: [
    "..hhhh...", ".hhhhhm..", ".hhhhmgg.", ".hhhhmffb", ".hhhhmfbB", "...uHu...",
  ], pal: { h: "#30303f", m: MAG, g: CY, f: "#6a7486", b: "#55545f", B: "#22222e", u: "#30303f", H: "#30303f" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
