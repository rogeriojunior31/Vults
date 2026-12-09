// Era V. The Neon Hacker's own clips. Who he is, in every clip: quiet and cool; he barely moves and
// never raises his voice. Everything he feels goes up on the hologram his glasses project in front of
// his beak (a check, an error, a skull, a diff, a flowchart), and the neon trim on his hood flips
// colour when he is excited. He lives on magenta energy drinks; the deck on his back is wired to his
// head. The keyboard comes out only to type (action, idle, search, threat, edit, web, stumble, the
// helper and the crew); every other clip has it slung away ("bare", techno.js) and the clips that speak
// to you turn the hood three-quarters to you ("front"). His crew are programs he runs on a server tower
// beside him, each its own shape: Ping, a ghost who ferries packets to the tower; Worm, a segmented
// worm who eats the bugs on the floor; Hoot, a wireframe owl perched on top, who keeps watch.
{
  const NAME = "Neon Hacker";
  const { CY, CY2, CYD, DEEP, MAG, RED, GREEN, WHITE, INK, SPARK, AMBER, P, bang, bits, ask } = TK;
  const MAGD = "#3a0e34", COP = "#3a6aff", BLUE = "#2a4ad8";
  // The keyboard he types on: the page checks it is the same in every frame that shows it.
  WEAPONS[NAME] = { name: "holo keyboard", chars: "kt", cols: [17, 28], pivot: [22, 16], angle: 0 };

  // His arms: a hoodie sleeve (3 px) and a slate hand; `up` shows the palm. A drawn arm takes the
  // hanging one's place.
  const arm = (sx, sy, drop) => (x, y, up) => ({ drop, draw: [["sleeve", sx, sy, x, y, "hoodieS", null, 1], ["glove", x, y, "slate", up]] });
  const LH = arm(7, 11, { chars: "AH", rows: [10, 19], cols: [6, 7] });
  const RH = arm(17, 10, { chars: "AH", rows: [10, 19], cols: [17, 18] });
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const RESTL = [6, 19], RESTR = [17, 19];
  const TAP = { rows: [31, 35], cols: [14, 21], dy: -1 };

  // The hologram redrawn from five rows of five: its own frame, its own picture.
  const COL = { S: CYD, ".": DEEP, c: CY, w: CY2, m: MAG, r: RED, g: GREEN, M: MAGD, a: AMBER, b: BLUE, B: COP };
  const SCREEN = (rows, frame = "S", extra = {}) => ({
    drop: { chars: "Sls", rows: [8, 14], cols: [23, 29] },
    vfx: pix(23, 8, [frame.repeat(7), ...rows.map((r) => frame + r + frame), frame.repeat(7)], { ...COL, ...extra }),
  });
  const TYPE = (k) => ({ gear: [0, k % 2], recolor: { k: k % 2 ? CY : CYD } });
  const NEON = (c) => ({ recolor: { m: c, c } });
  const LENS = (c) => ({ recolor: { g: c } });
  const rc = (...r) => ({ recolor: Object.assign({}, ...r.map((x) => x.recolor)) });

  // A key pose: { view, lh, rh: [x, y, up], screen: SCREEN(...), ...any frame field }.
  const F = ({ view, lh, rh, screen, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, screen ?? {}, rest);
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const step = (a, b) => F({ view: a.view, screen: a.screen, lh: a.lh || b.lh ? mix(a.lh, b.lh, 0.5, RESTL) : undefined, rh: a.rh || b.rh ? mix(a.rh, b.rh, 0.5, RESTR) : undefined, ms: 80 });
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

  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 12] }, front: { rows: [27, 35], cols: [13, 21] }, top: 20, dust: [7, 17] };

  const FOLD = { lh: [14, 14], rh: [10, 14] };
  // Done: the screen shows a green check, and he leans back with his arms folded.
  const CHECK = ["....g", "...g.", "g.g..", ".g...", "....."];
  DONE[NAME] = keys(false, [
    { view: BARE, screen: SCREEN(["c.c..", ".....", "....."].concat(["c....", "....."])), ms: 160 },
    { view: BARE, screen: SCREEN(CHECK), lamp: { x: 26, y: 11, r: 8, c: GREEN }, ms: 240 },
    { view: BARE, screen: SCREEN(CHECK), ...FOLD, head: [-1, 0], dx: -1, in: 1, fx: [["star", 30, 4, GREEN]], ms: 400 },
    { view: BARE, screen: SCREEN(CHECK), ...FOLD, head: [-1, 0], dx: -1, blink: 1, ms: 200 },
    { view: BARE, screen: SCREEN(CHECK), ...FOLD, head: [-1, 0], dx: -1, ms: 500 },
  ]).frames;

  // Sleep: arms folded in the hoodie, the hood drooping, the screen saver drifting a dot about.
  SLEEP[NAME] = [
    F({ view: BARE, ...FOLD, screen: SCREEN([".....", ".c...", ".....", ".....", "....."]), head: [0, 1], blink: 1, fx: [["zs", 22, -4, CYD]], ms: 1400 }),
    F({ view: BARE, ...FOLD, screen: SCREEN([".....", ".....", ".....", "...c.", "....."]), head: [0, 1], blink: 1, fx: [["zs", 22, -4, CYD], ["z", 25, -9, CY]], ms: 1400 }),
    F({ view: BARE, ...FOLD, screen: SCREEN([".....", ".....", "..c..", ".....", "....."]), head: [0, 1], blink: 1, ms: 700 }),
  ];

  // Approval: turned to you, he taps the screen as it flashes a red warning with its "!".
  const WARN = (f) => SCREEN(["..r..", "..r..", "..r..", ".....", "..r.."], f);
  APPROVAL[NAME] = [
    F({ view: FRONT, rh: [21, 12], screen: WARN("r"), vfx: [bang(26, -8, RED)], lamp: { x: 26, y: 11, r: 8, c: RED }, ms: 220 }),
    F({ view: FRONT, rh: [22, 11], screen: WARN("S"), vfx: [bang(26, -8, MAG)], ms: 220 }),
    F({ view: FRONT, rh: [21, 12], screen: WARN("r"), vfx: [bang(26, -8, RED)], lamp: { x: 26, y: 11, r: 8, c: RED }, ms: 220 }),
    F({ view: FRONT, rh: [22, 11], screen: WARN("S"), blink: 1, vfx: [bang(26, -8, MAG)], ms: 160 }),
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
  FAIL[NAME] = keys(false, [
    { view: BARE, screen: ERR(0), ms: 100 },
    { view: BARE, screen: ERR(1), head: [1, 0], ms: 120 },
    { view: BARE, screen: ERR(0), ms: 100 },
    { view: BARE, screen: ERR(1), rh: [19, 6], head: [0, 1], band: 1, in: 1, ms: 500 },
    { view: BARE, screen: ERR(1), rh: [19, 6], head: [0, 2], band: 1, blink: 1, ms: 700 },
  ]).frames;

  // Hello: turned to you, a smiley on the screen and a lazy two-finger wave.
  const SMILE = SCREEN([".....", ".c.c.", ".....", "c...c", ".ccc."]);
  HELLO[NAME] = keys(false, [
    { view: FRONT, screen: SMILE, ms: 160 },
    { view: FRONT, screen: SMILE, lh: [4, 5, 1], in: 1, ms: 200 },
    { view: FRONT, screen: SMILE, lh: [2, 4, 1], ms: 200 },
    { view: FRONT, screen: SMILE, lh: [4, 5, 1], ms: 200 },
    { view: FRONT, screen: SMILE, lh: [2, 4, 1], ...LENS(CY2), ms: 200 },
    { view: FRONT, screen: SMILE, in: 1, ms: 400 },
  ]).frames;

  const dotsRow = (n) => SCREEN([".....", ".....", "c.c.c".split("").map((c, i) => (c === "c" && i / 2 < n ? "c" : ".")).join(""), ".....", "....."]);
  const can = (x, y) => [["dots", MAG, x, y, x + 1, y, x, y + 1, x + 1, y + 1, x, y + 2, x + 1, y + 2], ["dots", CY, x, y + 1]];
  const bubble = (x, y, c) => pix(x, y, ["ccc", "c.c", "ccc", "c.."], { c, ".": DEEP });
  const DIGIT = { 3: ["ccc.", "...c", ".cc.", "...c", "ccc."], 2: ["ccc.", "...c", ".cc.", "c...", "cccc"], 1: [".c..", "cc..", ".c..", ".c..", "ccc."] };
  // An hourglass: full on top, running, then turned over on its side.
  const GLASS = [["ccccc", ".ccc.", "..c..", ".c.c.", "c...c"], ["c...c", ".c.c.", "..c..", ".ccc.", "ccccc"], [".....", "c...c", "ccccc", "c...c", "....."]];
  const siren = (k) => [["dots", k ? RED : COP, 3, 5, 4, 5, 3, 6, 4, 6], ["dots", k ? COP : RED, 21, 5, 22, 5, 21, 6, 22, 6]];

  // His crew: programs he runs on a server tower beside him. Ping, a ghost, carries packets from the
  // hologram to the tower; two adds Worm, a magenta segmented worm who eats the red bugs crawling on
  // the floor; three adds Hoot, a wireframe owl on top of the tower, who sweeps a scan over them.
  // The subagent clip is Ping coming out of the screen for the first time and finding the tower.
  const TW = { f: "#2a2a36", F: "#3e3e50", g: GREEN, r: RED, c: CY, ".": "#16161e" };
  const tower = (k) => pix(46, 22, ["FFFFFF", "F....F", k ? "Fg.c.F" : "Fc.g.F", "FFFFFF", "F....F", k ? "F.c.gF" : "Fg.c.F", "FFFFFF", "F....F", k ? "Fc..gF" : "F.gc.F", "FFFFFF", "F....F", "FFFFFF", "f.ff.f"], TW);
  const ghost = (x, y, k, pack) => [...pix(x, y, [".ccc.", "cwcwc", "ccccc", "ccccc", k ? "c.c.c" : ".c.c."], { c: CY, w: DEEP }), ...(pack ? [["dots", GREEN, x + 5, y + 2, x + 6, y + 2, x + 5, y + 3, x + 6, y + 3]] : [])];
  const PATH = [[31, 9], [34, 11], [37, 14], [40, 17], [42, 19], [38, 15], [35, 12], [32, 10]];
  // Worm humps along the floor, head (the cyan eye) first.
  const worm = (x, k) => pix(x, 32, k ? ["............", "MMmmMMmmMmmm", "mmMMmmMMmmwM"] : ["...MMM......", "..MmmmM..mmm", "mmM...MmmmwM"], { m: MAG, M: "#a0308c", w: CY2 });
  const BUGS = [40, 43];
  const bug = (x) => pix(x, 33, ["r.r", "rRr"], { r: "#7a1e2a", R: RED });
  // Hoot: ear tufts, two big eyes (shut on a blink), an amber beak, folded wings and feet.
  const hoot = (k, look) => pix(46, 14, ["c....c", "cccccc", k ? (look ? "wDcwDc" : "Dwc Dw".replace(" ", "c")) : "cccccc", "cc.acc", "c.cc.c", ".c..c."], { c: CY, w: CY2, D: DEEP, a: AMBER });
  const crew = (n, f) => {
    const [gx, gy] = PATH[f];
    const out = [...tower(f % 2), ...ghost(gx, gy, f % 2, f < 4)];
    if (f === 4) out.push(["dots", GREEN, 47, 23, 48, 23]);
    if (n >= 2) {
      const wx = 28 + f;
      out.push(...worm(wx, f % 2), ...BUGS.filter((b) => b > wx + 11).flatMap(bug));
      if (BUGS.includes(wx + 11)) out.push(["dots", RED, wx + 12, 31, wx + 13, 30]);
    }
    if (n === 3) {
      out.push(...hoot(f !== 6, f < 4));
      if (f === 2 || f === 3) out.push(["trail", 47, 18, 32 + f * 3, 32, CYD]);
    }
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => P(TYPE(f),
    SCREEN(f % 2 ? ["c.cc.", ".c.cc", "cc...", "c.cc.", ".ccc."] : [".ccc.", "c.cc.", ".c.cc", "cc...", "c.cc."]),
    { head: [1, f >= 4 ? 1 : 0], blink: f === 3 ? 1 : 0, vfx: crew(n, f), ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: chin on his hand, the screen counting "..." while he works it out.
    think: { loop: true, frames: [0, 1, 2, 3].map((n) => F({ view: BARE, rh: [19, 9], screen: dotsRow(n), head: [0, n === 3 ? -1 : 0], ms: 260 })) },
    // Reading: the lines scroll up the screen as he flicks them with a finger.
    read: { loop: true, frames: [
      F({ view: BARE, rh: [22, 13], screen: SCREEN(["cc.cc", "ccc..", ".....", "c.ccc", "cc.c."]), head: [1, 1], ms: 300 }),
      F({ view: BARE, rh: [22, 11], screen: SCREEN(["ccc..", ".....", "c.ccc", "cc.c.", "ccc.c"]), head: [1, 1], ms: 300 }),
      F({ view: BARE, rh: [22, 13], screen: SCREEN([".....", "c.ccc", "cc.c.", "ccc.c", "cc..."]), head: [1, 1], ms: 300 }),
      F({ view: BARE, rh: [22, 11], screen: SCREEN(["c.ccc", "cc.c.", "ccc.c", "cc...", "....."]), head: [1, 1], blink: 1, ms: 160 }),
    ] },
    // Asking: a big magenta "?" on the screen and a hand at the back of his hood.
    question: { loop: true, frames: [
      F({ view: BARE, lh: [7, 3], screen: SCREEN([".mmm.", "...m.", "..m..", ".....", "..m.."]), head: [1, -1], ms: 400 }),
      F({ view: BARE, lh: [8, 2], screen: SCREEN([".mmm.", "...m.", "..m..", ".....", "....."]), head: [1, -1], ms: 200 }),
      F({ view: BARE, lh: [7, 3], screen: SCREEN([".mmm.", "...m.", "..m..", ".....", "..m.."]), head: [1, -1], blink: 1, ms: 160 }),
    ] },
    // Listening: turned to you, a hand at the hood where the earbud is, the song's bars on the screen
    // and his head nodding.
    listen: { loop: true, frames: [
      F({ view: FRONT, lh: [7, 5], screen: SCREEN([".....", "...c.", ".c.c.", ".ccc.", "ccccc"]), ...NEON(CY), ms: 200 }),
      F({ view: FRONT, lh: [7, 6], screen: SCREEN(["..c..", "..c..", "c.cc.", "c.ccc", "ccccc"]), head: [0, 1], ms: 200 }),
      F({ view: FRONT, lh: [7, 5], screen: SCREEN([".....", "c....", "c..c.", "cc.cc", "ccccc"]), ...NEON(CY), ms: 200 }),
      F({ view: FRONT, lh: [7, 6], screen: SCREEN([".c...", ".c.c.", ".ccc.", "cccc.", "ccccc"]), head: [0, 1], ms: 200 }),
    ] },
    // Speaking: turned to you, little chat bubbles pop up out of the screen, one after another.
    speak: { loop: true, frames: [
      F({ view: FRONT, vfx: bubble(28, 3, CY), ms: 160 }),
      F({ view: FRONT, vfx: [...bubble(28, 1, CYD), ...bubble(24, 2, MAG)], ms: 160 }),
      F({ view: FRONT, vfx: [...bubble(28, -2, CYD), ...bubble(24, 0, MAG), ...bubble(30, 3, CY)], ms: 160 }),
      F({ view: FRONT, ms: 300 }),
    ] },
    // Dancing: a cool shuffle. The neon trim flips colour on the beat, the screen bounces, the hands
    // swing low, never above the waist.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE,
      lh: [[4, 16], [7, 18], [5, 14], [7, 18]][k], rh: [[19, 18], [20, 15], [19, 18], [21, 16]][k],
      screen: SCREEN(k % 2 ? ["m...m", ".m.m.", "..m..", ".m.m.", "m...m"] : ["..c..", ".c.c.", "c...c", ".c.c.", "..c.."]),
      ...NEON(k % 2 ? CY : MAG), head: [0, k % 2], dx: [0, 1, 0, -1][k], fx: k === 1 ? [["note", 22, -6, MAG]] : [], ms: 200 })) },
    // Swallowing (a dropped file): a magenta energy drink, tipped back; the glasses light up after.
    swallow: keys(false, [
      { view: BARE, rh: [19, 11], vfx: can(19, 8), ms: 240 },
      { view: BARE, rh: [20, 7], head: [0, -1], vfx: can(20, 4), in: 1, ms: 420 },
      { view: BARE, rh: [19, 11], vfx: can(19, 8), ms: 200 },
      { view: BARE, ...LENS(MAG), fx: [["spark", 19, 1, MAG]], in: 1, ms: 200 },
      { view: BARE, ...LENS(CY2), ...NEON(CY), ms: 400 },
    ]),
    // Preening: he pushes the glasses up the beak with one finger; the lens catches the light.
    preen: keys(false, [
      { view: BARE, rh: [19, 6], ms: 180 },
      { view: BARE, rh: [19, 5], head: [0, -1], ms: 180 },
      { view: BARE, rh: [19, 5], head: [0, -1], ...LENS(CY2), fx: [["star", 21, 1, WHITE]], ms: 300 },
      { view: BARE, in: 1, ms: 400 },
    ]),
    // Startled: the screen crashes into noise and he jerks back from it, hands up.
    startle: { loop: false, frames: [
      F({ view: BARE, lh: [5, 8, 1], rh: [19, 8, 1], screen: SCREEN(["mc.mc", ".mcm.", "cm.cm", "m.cmc", ".cm.m"], "m"), dy: -2, dx: -1, vfx: [bang(20, -8, MAG)], ms: 120 }),
      F({ view: BARE, lh: [5, 9, 1], rh: [19, 9, 1], screen: SCREEN(["c.mcm", "mc.c.", ".mcm.", "cm.mc", "m.c.m"], "m"), dy: -1, dx: -1, vfx: [bang(20, -8, CY)], ms: 140 }),
      F({ view: BARE, screen: SCREEN([".....", ".....", "ccccc", ".....", "....."]), ms: 200 }),
      F({ view: BARE, blink: 1, ms: 120 }), F({ view: BARE, ms: 400 }),
    ] },
    // Basking: the screen turned all the way up, its glow on his face, eyes shut, both palms held out
    // to it as to a fire.
    sun: { loop: true, frames: [12, 14].map((r) => F({ view: BARE, lh: [19, 13, 1], rh: [21, 11, 1],
      screen: SCREEN(["wwwww", "wcwcw", "wwwww", "wcwcw", "wwwww"], "c"), head: [-1, -1], blink: 1, lamp: { x: 26, y: 11, r, c: CY2 }, ms: 700 })) },
    // Threatening: the glasses go magenta and a skull grins on the screen; he keeps typing.
    threat: { loop: true, frames: [
      P(TYPE(1), SCREEN([".mmm.", "m.m.m", "mmmmm", ".m.m.", "....."], "r"), { ...rc(TYPE(1), LENS(MAG)), lamp: { x: 26, y: 11, r: 8, c: MAG }, ms: 300 }),
      P(TYPE(0), SCREEN([".mmm.", "m.m.m", "mmmmm", ".m.m.", ".m.m."], "r"), { ...rc(TYPE(0), LENS(MAG)), fx: [["vein", 18, -7, RED]], ms: 300 }),
    ] },
    // Gaping: a yawn behind a hand, the screen fogging over with a "z".
    gape: { loop: true, frames: [
      F({ view: BARE, screen: SCREEN(["ccc..", "..c..", ".c...", "ccc..", "....."]), head: [0, -1], blink: 1, ms: 300 }),
      F({ view: BARE, rh: [21, 9], screen: SCREEN(["ccc..", "..c..", ".c...", "ccc..", "....."]), head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [20, 26], dy: 1 }], vfx: [["dots", INK, 20, 6, 21, 6, 22, 6]], ms: 500 }),
      F({ view: BARE, screen: SCREEN(["..ccc", "...c.", "..c..", "..ccc", "....."]), blink: 1, ms: 300 }),
      F({ view: BARE, ms: 400 }),
    ] },
    // Taking off: on the thrusters, the bits streaming off him.
    fly: { loop: true, frames: TK.rise([9, 15], bits(4, 30, 20, 34)) },
    // Editing: a diff writes itself as he types, green lines in and red lines out.
    edit: { loop: true, frames: [
      P(TYPE(1), SCREEN(["gggg.", ".....", ".....", ".....", "....."]), { head: [1, 1], ms: 200 }),
      P(TYPE(0), SCREEN(["gggg.", "rrr..", ".....", ".....", "....."]), { head: [1, 1], ms: 200 }),
      P(TYPE(1), SCREEN(["gggg.", "rrr..", "ggggg", ".....", "....."]), { head: [1, 1], ms: 200 }),
      P(TYPE(0), SCREEN(["gggg.", "rrr..", "ggggg", "gg...", "rrrr."]), { head: [1, 1], ms: 360 }),
    ] },
    // Planning: a flowchart builds on the screen, and he drags each box into place with a finger.
    plan: { loop: true, frames: [
      F({ view: BARE, rh: [23, 9], screen: SCREEN(["ww...", ".....", ".....", ".....", "....."]), head: [1, 1], ms: 260 }),
      F({ view: BARE, rh: [23, 11], screen: SCREEN(["ww...", ".c...", "ww...", ".....", "....."]), head: [1, 1], ms: 260 }),
      F({ view: BARE, rh: [24, 11], screen: SCREEN(["ww...", ".c...", "wwcww", ".c...", "....."]), head: [1, 1], ms: 260 }),
      F({ view: BARE, rh: [24, 13], screen: SCREEN(["ww...", ".c...", "wwcww", ".c..c", "ww.gg"]), head: [1, 1], ms: 420 }),
      F({ view: BARE, screen: SCREEN(["ww...", ".c...", "wwcww", ".c..c", "ww.gg"]), head: [1, 1], blink: 1, ms: 200 }),
    ] },
    // A helper sent: he types Ping out. The ghost climbs out of the screen, looks about, finds the
    // server tower blinking on and floats over to it with its first packet. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      P(TYPE(1), SCREEN([".....", ".c.c.", ".ccc.", ".c.c.", "....."]), { ms: 220 }),
      P(TYPE(0), SCREEN([".....", ".....", ".....", ".....", "....."]), { vfx: ghost(29, 9, 0), ms: 160 }),
      P(TYPE(1), { vfx: [...ghost(31, 7, 1), ["dots", CYD, 46, 34, 51, 34]], ms: 200 }),
      P(TYPE(0), { vfx: [...ghost(31, 7, 0), ...pix(46, 28, ["FFFFFF", "F....F", "FFFFFF", "f.ff.f"], TW)], ms: 160 }),
      P(TYPE(1), { vfx: [...ghost(34, 10, 1, 1), ...pix(46, 25, ["FFFFFF", "F....F", "Fc.g.F", "FFFFFF", "F....F", "FFFFFF", "f.ff.f"], TW)], ms: 160 }),
      P(TYPE(0), { head: [1, 0], vfx: [...ghost(38, 15, 0, 1), ...tower(0)], ms: 180 }),
      P(TYPE(1), { head: [1, 1], vfx: [...ghost(42, 19, 1, 1), ...tower(1)], ms: 200 }),
      P(TYPE(0), { head: [1, 1], ...LENS(CY2), vfx: [...ghost(42, 19, 0), ...tower(0), ["dots", GREEN, 47, 23, 48, 23]], ms: 400 }),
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

    // Context nearly full: turned to you, the screen fills up from the bottom, amber then red, and the
    // hood sinks lower with each row; a hand drags down his face.
    heavy: { loop: true, frames: [2, 3, 4, 5].map((n, k) => F({ view: FRONT, rh: k >= 2 ? [18, 6] : undefined, head: [0, k >= 2 ? 1 : 0], band: k >= 2 ? 1 : 0,
      screen: SCREEN(Array.from({ length: 5 }, (_, i) => (i >= 5 - n ? (n >= 4 ? "rrrrr" : "aaaaa") : "....."))), ms: k === 3 ? 600 : 400 })) },
    // A tool failed and the job goes on: a key sticks, the screen goes blue with a "!", he hits the
    // keyboard once, it blinks back and he keeps typing.
    stumble: { loop: false, frames: [
      P(TYPE(1), SCREEN(["cc.c.", ".ccc.", "c.cc.", ".c.cc", "cc..."]), { ms: 140 }),
      P(TYPE(0), SCREEN(["ccccc", "ccccc", "ccccc", "ccccc", "ccccc"]), { ms: 100 }),
      P(SCREEN(["..w..", "..w..", "..w..", ".....", "..w.."], "b", { ".": BLUE }), { head: [1, 0], ms: 300 }),
      P(SCREEN(["..w..", "..w..", "..w..", ".....", "..w.."], "b", { ".": BLUE }), { head: [1, 0], blink: 1, ms: 160 }),
      P(SCREEN(["..w..", "..w..", "..w..", ".....", "..w.."], "b", { ".": BLUE }), { gear: [0, 2], head: [0, 1], fx: [["bang", 18, -6, CY2]], ms: 100 }),
      P(SCREEN([".....", ".....", "ccccc", ".....", "....."]), { gear: [0, 1], ms: 120 }),
      P(TYPE(1), SCREEN([".ccc.", "c.cc.", ".c.cc", "cc...", "c.cc."]), { ...rc(TYPE(1), LENS(CY2)), ms: 200 }),
      P(TYPE(0), SCREEN(["c.cc.", ".c.cc", "cc...", "c.cc.", ".ccc."]), { ms: 300 }),
    ] },
    // Before he sleeps: a long stretch, both arms up, the jaw open; the screen dims to a "z" and the
    // arms fold back into the hoodie.
    yawn: keys(false, [
      { view: BARE, ms: 160 },
      { view: BARE, lh: [3, 1], rh: [21, 1], head: [0, -1], in: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [20, 26], dy: 1 }], vfx: [["dots", INK, 20, 6, 21, 6, 22, 6]], ms: 600 },
      { view: BARE, lh: [3, 1], rh: [21, 1], head: [0, -1], screen: SCREEN(["ccc..", "..c..", ".c...", "ccc..", "....."]), ms: 300 },
      { view: BARE, ...FOLD, in: 1, screen: SCREEN(["ccc..", "..c..", ".c...", "ccc..", "....."], "S", { c: CYD }), ms: 300 },
      { view: BARE, ...FOLD, head: [0, 1], blink: 1, screen: SCREEN([".....", ".....", ".....", ".....", "....."]), ms: 900 },
    ]),
    // The user stopped him: turned to you, a pause sign on the screen, both palms up, one nod.
    stopped: keys(false, [
      { view: FRONT, ms: 100 },
      { view: FRONT, lh: [4, 12, 1], rh: [19, 12, 1], in: 1, screen: SCREEN([".a.a.", ".a.a.", ".a.a.", ".a.a.", "....."]), ms: 400 },
      { view: FRONT, lh: [4, 12, 1], rh: [19, 12, 1], head: [0, 1], screen: SCREEN([".a.a.", ".a.a.", ".a.a.", ".a.a.", "....."]), ms: 220 },
      { view: FRONT, lh: [4, 12, 1], rh: [19, 12, 1], screen: SCREEN([".a.a.", ".a.a.", ".a.a.", ".a.a.", "....."]), ms: 400 },
      { view: FRONT, in: 1, screen: SCREEN([".....", ".....", ".....", ".....", "....."]), ms: 700 },
    ]),
    // Out of turns until the plan resets: an hourglass turns on the screen, again and again; he sips a
    // drink and taps a foot.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, rh: k === 4 ? [20, 7] : [19, 11], head: k === 4 ? [0, -1] : [0, 0],
      legs: k % 2 ? [TAP] : [], vfx: can(k === 4 ? 20 : 19, k === 4 ? 4 : 8), blink: k === 5 ? 1 : 0,
      screen: SCREEN(GLASS[k % 3]),
      ms: 300 })) },
    // The checks passed: turned to you, fireworks on the screen and in the air, both fists up.
    celebrate: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, lh: [4, 3], rh: [19, 3], in: 1, screen: SCREEN(["....g", "...g.", "g.g..", ".g...", "....."]), ...NEON(GREEN), ms: 220 },
      { view: FRONT, lh: [4, 2], rh: [19, 2], screen: SCREEN(["g.g.g", ".ggg.", "ggwgg", ".ggg.", "g.g.g"]), vfx: [["burst", 30, -2, 3, GREEN]], ...NEON(CY), ms: 220 },
      { view: FRONT, lh: [4, 3], rh: [19, 3], screen: SCREEN(["m.c.m", ".....", "c...c", ".....", "m.c.m"]), vfx: [["burst", 36, -6, 4, MAG], ["dots", CY2, 32, 0, 38, 2]], fx: [["note", 2, -6, GREEN]], ...NEON(GREEN), ms: 260 },
      { view: FRONT, lh: [4, 2], rh: [19, 2], screen: SCREEN(["....g", "...g.", "g.g..", ".g...", "....."]), vfx: [["dots", GREEN, 30, 4, 36, 2, 33, 7]], ...NEON(MAG), ms: 260 },
      { view: FRONT, in: 1, screen: SCREEN(["....g", "...g.", "g.g..", ".g...", "....."]), ms: 400 },
    ]),
    // The checks failed: sirens outside. He kills the screen and pulls the hood down tight in both
    // hands, sinking into it as the lights sweep red and blue across him.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => F({ view: BARE, ...(k ? { lh: [10, 3], rh: [15, 3] } : {}),
      screen: SCREEN(k ? [".....", ".....", ".....", ".....", "....."] : ["r.B.r", "B.r.B", "r.B.r", "B.r.B", "r.B.r"], k ? "M" : "r"),
      head: k ? [0, 1] : [1, 0], dy: k ? 1 : 0, ...rc(LENS(k ? DEEP : RED), NEON(k % 2 ? COP : RED)),
      vfx: siren(k % 2), lamp: { x: k % 2 ? 0 : 30, y: 6, r: 10, c: k % 2 ? COP : RED }, fx: k === 0 ? [["bang", 12, -8, RED]] : [], ms: 200 })) },
    // An answer about to run out of time: turned to you, a red countdown on the screen, and he points
    // at it, a foot tapping.
    hurry: { loop: true, frames: [3, 2, 1, 0].map((n, k) => F({ view: FRONT, rh: [21, 13],
      screen: SCREEN(n ? DIGIT[n].map((r) => "." + r) : ["r.r.r", ".r.r.", "r.r.r", ".r.r.", "r.r.r"], n ? "r" : "S", { c: n > 1 ? AMBER : RED }),
      legs: k % 2 ? [TAP] : [], vfx: [bang(28, -8, k % 2 ? RED : AMBER)], ms: 260 })) },
    // His programs at work beside him: Ping, then Worm, then Hoot.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = TK.bird("gyps-tenuirostris");
  HEADS[NAME] = { rows: [
    "..hhhh...", ".hhhhhm..", ".hhhhmgg.", ".hhhhmffb", ".hhhhmfbB", "...uHu...",
  ], pal: { h: "#30303f", m: MAG, g: CY, f: "#6a7486", b: "#55545f", B: "#22222e", u: "#30303f", H: "#30303f" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
