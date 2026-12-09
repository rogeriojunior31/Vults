// Era III. The Ramskull Reaver's own clips, every one of them here. Who he is, in every clip: a
// white-backed vulture who dug himself out of the barrow and armed himself from it. A war-chief with
// no warband left: loud, proud, quick to boast and quicker to swing, counting his trophies, never
// sitting when he can stand. His heart is the ghost-fire ember in his ribcage, and it shows how he
// feels: it breathes at rest, blazes when he is glad or angry (red, then), gutters when he fails and
// sinks to a coal when he sleeps; he can take it out and hold it up like a lantern. The ram's skull is
// his helm, and he lowers its horns when he charges. The jawbone axe is Grin, teeth on its edge. His
// wings are bare bone now, a few black feathers still hanging from them. At rest Grin stands in his
// far hand; when that hand has other work the axe goes ("bare", crypt.js), and the clips that speak
// to you turn him to you ("front"). His crew is the barrow's war camp: Rattle, a crow who is only
// bones, sorting a heap of them; a brazier made of a ram's skull on femurs, burning ghost-fire; and a
// little skeleton drummer beating a drum made from a ribcage.
{
  const NAME = "Ramskull Reaver";
  const GF = "#6af0c8", GF2 = "#d2fff2", GFD = "#24a088", GFX = "#145a50";
  const BONEW = "#fff8e8", BONE = "#ece2c8", BONEM = "#c4b896", BONED = "#a8966e", BONEX = "#6e5e42";
  const INK = "#141016", AMBER = "#ffb347", EMBER = "#6b4a2a", BLOOD = "#e8463c", DIRT = "#4a3a2a", DIRTL = "#6a5440";
  const COP = "#3a6aff", SIREN = "#ff4a5a", SWEAT = "#8ab4ff", GREEN = "#7ad86a", HIDE = "#b8a07a", HIDED = "#7a6448";
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    if (a.recolor || p.recolor) o.recolor = { ...a.recolor, ...p.recolor };
    return o;
  }, {});

  // Grin, the jawbone axe, leaves the drawing and is drawn at a hand. The hand at rest covers the
  // femur haft: `fill` puts back the bone it hides.
  WEAPONS[NAME] = { name: "jawbone axe", chars: "PpQvTNIiJdk", pivot: [5.5, 18], angle: -90, fill: [5, 13, 18, "I"] };
  // His far arm: a sleeve a step lighter than the cape, 3 px, and a leather hand. It drops the arm it
  // replaces (hanging in "bare", at your left in "front").
  const ARM = "ulmCF";
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const DROP = { chars: ARM, rows: [13, 21], cols: [4, 8], to: "A" }, DROPF = { chars: ARM, rows: [13, 21], cols: [2, 6], to: "A" };
  const SP = (hx, hy, ang) => ({ side: "bare", drop: DROP, draw: [["sleeve", 7, 13, hx, hy, "duskS", null, 1], ["weapon", hx, hy, ang], ["fist", hx, hy, "leather"]] });
  const HAND = (hx, hy, up) => ({ side: "bare", drop: DROP, draw: [["sleeve", 7, 13, hx, hy, "duskS", null, 1], ["glove", hx, hy, "leather", up]] });
  const SPF = (hx, hy, ang) => ({ side: "front", drop: DROPF, draw: [["sleeve", 4, 13, hx, hy, "duskS", null, 1], ["weapon", hx, hy, ang], ["fist", hx, hy, "leather"]] });
  const HANDF = (hx, hy, up) => ({ side: "front", drop: DROPF, draw: [["sleeve", 4, 13, hx, hy, "duskS", null, 1], ["glove", hx, hy, "leather", up]] });
  // Turned to you he rests Grin on its blade by his foot.
  const STANDF = [3, 17], RESTF = 90;
  // Grin stood in the ground behind him while his hand is busy.
  const PLANT = { draw: [["weapon", 1, 17, -90]] };

  // His heart, the ember in his ribs (recoloured, so it moves with him).
  const COAL = { recolor: { G: GFX, y: GFD, Y: GF } };
  const BRIGHT = { recolor: { G: GF, y: GF2, Y: "#ffffff" } };
  const OUT = { recolor: { G: INK, y: GFX, Y: GFD, f: GFD, U: GFD } };
  const RAGE = { recolor: { G: "#8a2a1a", y: "#e8563a", Y: "#ffc0a0", f: "#ff5a3a", U: "#ffd0b0" } };
  const AMB = { recolor: { G: EMBER, y: AMBER, Y: "#ffe0a0" } };
  const BLAZE = { recolor: { G: GF, y: GF2, Y: "#ffffff", f: GF2, U: "#ffffff" } };
  // Sparks of the ember out between his ribs (side, front).
  const sparks = (pts, c = GF) => ["dots", c, ...pts.flat()];
  const HEART = [11, 16], HEARTF = [14, 16];

  // Props.
  // His bone wings, opened from his back: struts of bone, black feathers still hanging between them.
  const WINGB = { b: BONE, B: BONED, r: BONEX, f: "#1e1c26", F: "#34323f" };
  const WINGS = [
    ["b.b........", ".bbb.......", "f.bbb......", "fF.bbB.....", ".fFf.bbB...", ".fFfF.bbB..", "..fFfFfbbB.", "..ffFfF.bbB", "...fFfFf.bB", "...f.FfF..r", "....f.f...."],
    ["bb.b........", ".bbbbbbbbbB.", "..fFfFfFfbbB", "...fFfFfF.Br", "....f.F.f..."],
  ];
  // Raised (0) or swept back (1); `dy` follows the body when he leaves the ground (vfx ignore dy).
  const wing = (k = 0, dy = 0) => pix(k ? -6 : -4, (k ? 9 : 3) + dy, WINGS[k], WINGB);
  const wingsF = (dy = 0) => [...pix(-5, 3 + dy, WINGS[0], WINGB), ...pix(24, 3 + dy, WINGS[0].map((r) => [...r].reverse().join("")), WINGB)];
  const moon = (k) => pix(12, -7, k ? [".mmm.", "mMMmm", "mMMMm", "mmMMm", ".mmm."] : [".mmm.", "mMmmm", "mMMmm", "mMMMm", ".mmm."], { m: "#b8c8d0", M: "#e8f0f4" });
  // A bone and a skull, for heaps and lines.
  const bone = (x, y) => pix(x, y, ["o..o", "oOOo", "o..o"], { o: BONE, O: BONEM });
  const skull = (x, y, lit) => pix(x, y, [".oo.", "oooO", lit ? "eoeO" : "koko", ".OO."], { o: BONE, O: BONEM, k: INK, e: GF });
  // A hide scrawled with his battles.
  const hide = (x, y, k) => pix(x, y, ["hhhhhhh", "hdhHdhh", "hhdhhdh", k ? "hdddhhh" : "hddhhdh", "hhhhdhh", ".h.hhh."], { h: HIDE, H: GF, d: HIDED });
  // A drinking horn, a war horn, a whetstone, a bone hourglass.
  const warhorn = (x, y) => pix(x, y, ["..zZx", ".zZx.", "zZx..", "Zx..."], { z: BONED, Z: BONE, x: BONEW });
  const whet = (x, y) => pix(x, y, ["ssss", "SSSS"], { s: "#8e8a96", S: "#5e5a64" });
  const GLASS = [
    ["oooo", "osso", ".ss.", ".s..", "o..o", "o..o", "oooo"], ["oooo", "o..o", ".ss.", ".s..", "o..o", "osso", "oooo"],
    ["oooo", "o..o", ".s..", ".s..", "osso", "osso", "oooo"], ["oooo", "o..o", "....", "....", "osso", "osso", "oooo"],
  ];
  const glass = (x, y, k) => pix(x, y, GLASS[k % 4], { o: BONEM, s: GF });
  const SHAPE = (x0, y0, x1, y1) => ["trail", x0, y0, x1, y1, BONEX];

  // Attack: the ram's charge and the cleave. He lowers the horns, takes a step, heaves Grin back over
  // his shoulder and brings it down; the jaw bites, the ember in his ribs blazes, and a burst of
  // ghost-fire goes up where the blade lands.
  ACTIONS[NAME] = [
    P(SP(5, 18, -90), { head: [1, 1], ms: 200 }),
    P(SP(7, 8, -125), BRIGHT, { head: [1, 1], lean: -1, ms: 220 }),
    P(SP(9, 5, -110), BRIGHT, { head: [1, 1], lean: -1, dy: -1, ms: 140 }),
    P(SP(16, 10, -20), BLAZE, { head: [1, 1], lean: 1, dx: 1, vfx: [["arc", 9, 12, 16, -110, -20, GF, 2]], glow: 1, ms: 60 }),
    P(SP(19, 15, 30), BLAZE, { head: [1, 1], lean: 1, dx: 2, vfx: [["arc", 9, 12, 18, -60, 30, GFD, 2], ["burst", 33, 26, 4, GF]], glow: 1, ms: 120 }),
    P(SP(19, 15, 30), BRIGHT, { head: [1, 1], lean: 1, dx: 2, vfx: [["burst", 34, 26, 6, GFD], ["dots", GF, 40, 20, 41, 30, 28, 19, 38, 33], ["dots", DIRTL, 31, 34, 37, 34]], ms: 160 }),
    P(SP(14, 14, -30), { dx: 1, vfx: [["dots", GFD, 42, 18, 43, 29]], ms: 180 }),
    P(SP(5, 18, -90), { ms: 360 }),
  ];

  // Running a command: a war-chief's charge, horns lowered, Grin over his shoulder, the shield before him.
  RUN[NAME] = { back: { rows: [33, 35], cols: [5, 12] }, front: { rows: [33, 35], cols: [13, 19] }, top: 33, dust: [7, 16], extra: P(SP(7, 12, -112), { head: [1, 1] }) };

  // Done: the war-cry. He raises Grin high and bellows, the bone wings open, the ember blazes and
  // ghost-fire goes up out of his ribs; the shards of a broken ring of bone fall round him.
  DONE[NAME] = [
    P(SP(5, 18, -90), { ms: 200 }),
    P(SP(8, 4, -80), BRIGHT, { head: [0, -1], dy: -1, ms: 180 }),
    P(SP(8, 2, -80), BLAZE, { head: [0, -2], vfx: [...wing(1), sparks([[11, 12], [10, 10]], GF2)], glow: 1, fx: [["bang", 15, -8, GF]], ms: 200 }),
    P(SP(8, 2, -80), BLAZE, { head: [0, -2], vfx: [...wing(0), sparks([[10, 8], [12, 5], [9, 2]]), ["ring", 14, 34, 10, 2, BONEM, true]], glow: 1, ms: 240 }),
    P(SP(8, 2, -80), BLAZE, { head: [0, -2], vfx: [...wing(0), sparks([[11, 1], [13, -3]], GF2), sparks([[8, -1], [14, 2]], GFD), ["ring", 14, 34, 13, 2, BONED, true]], glow: 1, ms: 260 }),
    P(SP(8, 3, -80), BRIGHT, { head: [0, -1], vfx: [...wing(1), sparks([[12, -6], [7, -4]], GFD)], ms: 260 }),
    P(SP(5, 18, -90), { ms: 600 }),
  ];

  // Sleep: on his feet, leaning on Grin, the horns sunk on his chest; the ember sinks to a coal and
  // breathes slowly.
  SLEEP[NAME] = [0, 1, 2, 3].map((k) => P(k % 2 ? COAL : {}, COAL, { head: [1, 2], band: k % 2, blink: 1, fx: k % 2 ? ZZ(12, -2) : Z(12, -2),
    ...(k === 2 ? { recolor: { G: GFX, y: GFX, Y: GFD } } : {}), ms: 1300 }));

  // Approval: turned to you, Grin grounded, he waits on your word; the ember beats amber under the "!".
  APPROVAL[NAME] = [
    P(SPF(...STANDF, RESTF), { ms: 140 }),
    P(SPF(3, 16, RESTF), AMB, { dy: -1, fx: [["bang", 13, -7, AMBER]], glow: 1, ms: 300 }),
    P(SPF(...STANDF, RESTF), { vfx: [["puff", 6, 35, 1]], fx: [["bang", 13, -7, AMBER]], ms: 260 }),
    P(SPF(...STANDF, RESTF), AMB, { fx: [["bang", 13, -7, AMBER]], glow: 1, ms: 300 }),
    P(SPF(...STANDF, RESTF), { blink: 1, fx: [["bang", 13, -7, AMBER]], ms: 260 }),
  ];

  // Search: he reaches into his ribs and takes the ember out, holds it up like a lantern and looks
  // low and high with it, until something shines back.
  const LANTERN = (x, y) => [["dots", GFD, x - 1, y, x + 1, y, x, y - 1, x, y + 1], ["dots", GF2, x, y]];
  const HELD = (hx, hy) => P(PLANT, HAND(hx, hy), OUT, { recolor: { f: GF, U: GF2 }, vfx: LANTERN(hx + 1, hy - 2), lamp: { x: hx + 1, y: hy - 2, r: 9, c: GF } });
  SEARCH[NAME] = [
    P(PLANT, HAND(11, 16), { head: [1, 1], ms: 260 }),
    P(HELD(15, 12), { head: [1, 1], ms: 220 }),
    P(HELD(18, 24), { head: [1, 2], vfx: [["trail", 21, 23, 30, 31, GFD]], ms: 360 }),
    P(HELD(19, 6), { head: [1, -1], vfx: [["trail", 22, 4, 31, 0, GFD]], ms: 360 }),
    P(HELD(19, 13), { head: [1, 0], blink: 1, ms: 200 }),
    P(HELD(19, 13), { head: [1, 0], vfx: [["trail", 22, 11, 32, 12, GF], ["burst", 33, 12, 2, GF2]], fx: [["bang", 13, -7, GF]], glow: 1, ms: 460 }),
  ];

  // Fail: he swings Grin down hard on the shield's rim and the jaw snaps off the haft; it falls, the
  // ember gutters, and he sits down behind the shield with the bare femur across his knees.
  const JAWBIT = pix(-2, 30, ["..vpp", ".TpPp", "NpPpQ", "TpQv."], { v: BONEX, p: BONEM, P: BONE, Q: BONED, T: BONEW, N: INK });
  const SHAFT = { draw: [["sleeve", 7, 13, 8, 20, "duskS", null, 1], ["fist", 8, 20, "leather"]], vfx: [["trail", 3, 21, 15, 21, BONE], ["trail", 4, 22, 14, 22, BONEM]] };
  FAIL[NAME] = [
    P(SP(9, 5, -110), BRIGHT, { ms: 200 }),
    P(SP(16, 12, 0), BLAZE, { vfx: [["burst", 26, 12, 2, BONEM]], fx: [["bang", 13, -7]], ms: 120 }),
    P(BARE, { drop: DROP }, SHAFT, OUT, { vfx: [...JAWBIT, ["dots", BONE, 24, 8, 26, 10]], ms: 200 }),
    ...SHAKE(P(BARE, { drop: DROP }, SHAFT, OUT, { vfx: JAWBIT, recolor: { f: BLOOD, U: "#ffb0a0" } }), 4, 70),
    ...DOWN(10, -1, P(BARE, { drop: DROP }, SHAFT, COAL, { sink: { by: 4, above: 33 }, head: [-1, 1], vfx: JAWBIT })),
  ];

  // Hello: turned to you, he raises Grin overhead and knocks the haft on his shield twice; the ember
  // flares at each knock.
  HELLO[NAME] = [
    P(SPF(...STANDF, RESTF), { ms: 200 }),
    P(SPF(4, 6, -90), { ms: 200 }),
    P(SPF(9, 14, -60), BRIGHT, { vfx: [["burst", 15, 20, 2, BONEM]], fx: [["talk", 25, -4, BONEM]], ms: 180 }),
    P(SPF(7, 11, -70), { ms: 140 }),
    P(SPF(9, 14, -60), BRIGHT, { vfx: [["burst", 15, 20, 2, BONEM]], fx: [["talk", 25, -4, GF]], ms: 180 }),
    P(SPF(4, 6, -90), { blink: 1, ms: 220 }),
    P(SPF(...STANDF, RESTF), { ms: 400 }),
  ];

  // His crew, the barrow's war camp, on the right of him: Rattle the bone crow sorts a heap of bones;
  // two adds the brazier (a ram's skull on femurs, burning ghost-fire); three adds the skeleton
  // drummer and his ribcage drum. The subagent clip is Rattle arriving.
  const CROW = { b: BONE, B: BONED, k: INK, e: GF };
  const CROWS = [
    ["..bbb...", ".bkebB..", "bbbbbB..", "...bBbb.", "..bBbBbb", "..bbBbB.", "...b.b..", "..bb.bb."],
    ["........", "........", "..bbb...", ".bkebBb.", "bbbbBbBb", "...bbBB.", "...b.b..", "..bb.bb."],
  ];
  const crow = (x, k, y = 27) => pix(x, y, CROWS[k % 2], CROW);
  const heap = (k) => [...bone(37, 32), ...bone(40, 33), ...skull(38, 30), ...(k % 2 ? bone(36, 34) : bone(41, 31))];
  const BRAZ = { o: BONE, O: BONEM, r: BONEX, k: INK, g: GF, G: GF2, d: GFD };
  const brazier = (k) => pix(46, 18, [
    k % 2 ? "..g.d..." : ".d..g...", k % 2 ? ".gGgd..." : "..gGg...", ".dgGgd..", "rOooooOr", "rokooko.", ".oooooO.", "..oOoO..",
    "..r..r..", "..r..r..", ".r....r.", ".r....r.", "r......r", "r......r", "r......r", "r.......", "........", "........",
  ], BRAZ);
  const DRUM = { o: BONE, O: BONEM, r: BONEX, k: INK, e: GF, s: HIDE, S: HIDED };
  const drummer = (k) => pix(53, 22, [
    ".ooo.....", "okeo.....", ".oo......", "..o..o...", ".ooo.o...", k % 2 ? "o.o.ss..." : "o.osso...", "..oSSSS..", "..oSrSr..",
    "..oSSSS..", "..o.o....", ".o...o...", ".o...o...", "oo...oo..", ".........",
  ], DRUM);
  const camp = (n, f) => {
    const out = [...heap(f), ...crow(31, f)];
    if (n >= 2) out.push(...brazier(f));
    if (n === 3) out.push(...drummer(f));
    return out;
  };
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) => P(f % 4 === 1 ? BRIGHT : {}, {
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0, vfx: camp(n, f), fx: n === 3 && f % 2 ? [["note", 56, 17, BONEM]] : f === 2 ? [["note", 22, -4, BONEM]] : [],
    ...(n >= 2 ? { lamp: { x: 50, y: 19, r: 9, c: GF } } : {}), ms: 220 })) });

  UNIQUE[NAME] = {
    // Thinking: he leans on Grin with his chin on his fist, and the ember thinks for him: it dims and
    // brightens, and the thought rises out of his ribs, dot by dot.
    think: { loop: true, frames: [
      P(SP(9, 11, -90), { head: [1, 1], ms: 460 }),
      P(SP(9, 11, -90), BRIGHT, { head: [1, 1], vfx: [sparks([[12, 12]])], ms: 360 }),
      P(SP(9, 11, -90), COAL, { head: [1, 1], vfx: [sparks([[13, 9]], GFD)], fx: [["dot", 18, -2, GF]], ms: 360 }),
      P(SP(9, 11, -90), BRIGHT, { head: [1, 1], fx: [["dot", 18, -2, GF], ["dot", 20, -4, GF]], ms: 360 }),
      P(SP(9, 11, -90), BLAZE, { head: [1, 1], fx: [["dot", 18, -2, GF], ["dot", 20, -4, GF], ["dot", 22, -6, GF2]], glow: 1, ms: 560 }),
      P(SP(9, 11, -90), { head: [1, 1], blink: 1, ms: 140 }),
    ] },
    // Reading: a hide scrawled with his old battles, held up in his hand, Grin stood behind him; the
    // ember lights it and he reads it down.
    read: { loop: true, frames: [0, 1, 2, 3].map((k) => P(PLANT, HAND(18, 14), k === 1 ? BRIGHT : {}, {
      head: [1, k < 2 ? 1 : 2], blink: k === 3 ? 1 : 0, vfx: [...hide(17, 8, k % 2), ...(k < 3 ? [["dots", GF2, 18 + k * 2, 9 + k]] : [])],
      ms: k === 3 ? 160 : 520 })) },
    // Asking: he scratches under a horn with his free hand, head tilted one way, then the other.
    question: { loop: true, frames: [
      P(PLANT, HAND(10, 5), { head: [-1, 0], fx: [["ask", 13, -7, BONEM]], ms: 420 }),
      P(PLANT, HAND(10, 4), { head: [-1, 0], blink: 1, fx: [["ask", 13, -8, GF]], ms: 140 }),
      P(PLANT, HAND(10, 5), { head: [1, 0], fx: [["ask", 13, -7, BONEM]], ms: 420 }),
      P(PLANT, HAND(10, 4), { head: [1, 0], fx: [["ask", 13, -8, GF]], ms: 300 }),
    ] },
    // Listening: he turns his head so the horn's spiral, where his ear was, takes the sound; the ember
    // flickers with each word that comes in.
    listen: { loop: true, frames: [
      { head: [-1, 1], ms: 300 },
      P(BRIGHT, { head: [-1, 1], vfx: [["arc", 8, 6, 4, 120, 240, GF, 1]], ms: 260 }),
      P({ head: [-1, 1], vfx: [["arc", 8, 6, 4, 120, 240, GF, 1], ["arc", 8, 6, 7, 125, 235, GFD, 1]] }, { ms: 260 }),
      P(BRIGHT, { head: [-1, 1], vfx: [["arc", 8, 6, 7, 125, 235, GFD, 1]], ms: 260 }),
      { head: [-1, 1], blink: 1, ms: 160 },
      { head: [-1, 1], ms: 400 },
    ] },
    // Speaking: turned to you, the ember in his ribs keeps time with his words.
    speak: { loop: true, frames: [
      P(BRIGHT, { fx: [["talk", 22, -3, BONEM]], ms: 170 }),
      { fx: [["talk", 22, -3, BONEM]], ms: 140 },
      P(BLAZE, { fx: [["talk", 22, -3, GF]], glow: 1, ms: 170 }),
      { blink: 1, ms: 110 }, { ms: 300 },
    ].map((f) => P(SPF(...STANDF, RESTF), f)) },
    // Dancing: a war dance. He stamps from foot to foot and whirls Grin over his horns, the ember
    // flaring on each stamp.
    dance: { loop: true, frames: [
      P(SP(9, 3, -150), BRIGHT, { dy: -1, lean: -1, fx: [["note", 9, -8, BONEM]], ms: 200 }),
      P(SP(9, 3, -60), { vfx: [["dots", BONEM, 3, 35, 9, 35], ["arc", 9, 3, 10, -150, -60, GFD, 1]], ms: 140 }),
      P(SP(9, 3, 30), BRIGHT, { dy: -1, lean: 1, fx: [["note", 24, -5, GF]], ms: 200 }),
      P(SP(9, 3, 120), { vfx: [["dots", BONEM, 15, 35, 21, 35], ["arc", 9, 3, 10, 30, 120, GFD, 1]], ms: 140 }),
    ] },
    // Swallowing (a dropped file): he does not eat; he feeds it to his heart. He opens his ribs with
    // his hand, puts the thing in, and the ember takes it and blazes.
    swallow: { loop: false, frames: [
      P(PLANT, HAND(17, 8), { vfx: bone(17, 4), ms: 260 }),
      P(PLANT, HAND(13, 13), { head: [1, 1], vfx: bone(12, 11), ms: 220 }),
      P(PLANT, HAND(12, 16), { head: [1, 1], ms: 200 }),
      P(PLANT, HAND(13, 18), BLAZE, { head: [1, 1], vfx: [sparks([[12, 13], [10, 12], [13, 11]], GF2)], glow: 1, ms: 300 }),
      P(PLANT, BRIGHT, { head: [0, 0], blink: 1, vfx: [sparks([[11, 9], [12, 6]], GFD)], ms: 260 }),
      { blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Preening: he buffs the ram's skull with his sleeve until it shines, then fluffs the white ruff.
    preen: { loop: false, frames: [
      P(PLANT, HAND(12, 2), { head: [0, 1], ms: 220 }),
      P(PLANT, HAND(15, 1), { head: [0, 1], ms: 160 }),
      P(PLANT, HAND(12, 2), { head: [0, 1], ms: 160 }),
      P(PLANT, HAND(15, 1), { head: [0, 1], fx: [["star", 13, -4, BONEW]], ms: 260 }),
      { head: [0, 1], lift: { chars: "wWg", rows: [10, 12], dy: -1 }, ms: 240 },
      { head: [-1, 1], lift: { chars: "wWg", rows: [10, 12], dy: -1 }, vfx: [["dots", "#f2eee6", 22, 12, 23, 12]], ms: 200 },
      { blink: 1, vfx: [["dots", "#f2eee6", 25, 22, 26, 23]], ms: 200 }, { ms: 400 },
    ] },
    // Startled: the ember flares white and sparks fly out of his ribs; he jumps, shield up.
    startle: { loop: false, frames: [
      P(BLAZE, { vfx: [sparks([[12, 12], [9, 13]], GF2)], glow: 1, ms: 120 }),
      P(BLAZE, { dy: -2, gear: [0, -1], vfx: [sparks([[13, 7], [8, 8], [12, 5]], GF2)], fx: [["bang", 13, -8]], glow: 1, ms: 140 }),
      P(BRIGHT, { dy: -1, gear: [0, -1], vfx: [sparks([[14, 3], [7, 4]], GFD)], fx: [["bang", 13, -7]], ms: 200 }),
      { head: [1, 0], ms: 240 },
      { head: [-1, 0], ms: 240 },
      { blink: 1, ms: 160 }, { ms: 400 },
    ] },
    // Basking: the dead bask in the moon. Turned to you, he opens both bone wings to it, eyes shut, and
    // the ember goes as pale as the light.
    sun: { loop: true, frames: [0, 1].map((k) => P(SPF(...STANDF, RESTF), { head: [0, -1], blink: 1, band: k,
      recolor: { G: GFD, y: "#b8f0e0", Y: "#ffffff" }, vfx: [...wingsF(k), ...moon(k)], lamp: { x: 13, y: -6, r: 24, c: "#c8e0f0" }, ms: 900 })) },
    // Threatening: horns down, shield forward, Grin raised; the ember and his eyes burn red and he
    // snorts a breath of cold.
    threat: { loop: true, frames: [
      P(SP(8, 5, -120), RAGE, { head: [1, 1], gear: [1, 0], lean: 1, ms: 500 }),
      P(SP(8, 4, -120), RAGE, { head: [1, 1], gear: [1, 0], lean: 1, vfx: [["puff", 28, 9, 1]], fx: [["vein", 21, -5]], glow: 1, ms: 160 }),
      P(SP(8, 4, -120), RAGE, { head: [1, 1], gear: [1, 0], lean: 1, dx: 1, ms: 90 }),
      P(SP(8, 5, -120), RAGE, { head: [1, 1], gear: [1, 0], lean: 1, ms: 400 }),
    ] },
    // Gaping: a long gape, head thrown back under the skull, the ember breathing out with it.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 300 },
      P(BRIGHT, { head: [0, -2], blink: 1, vfx: [["dots", INK, 25, 9, 26, 9]], ms: 300 }),
      P(BRIGHT, { head: [0, -2], blink: 1, vfx: [["dots", INK, 25, 9, 26, 9], sparks([[12, 11]], GFD)], ms: 300 }),
      { head: [0, -1], blink: 1, ms: 240 },
      { ms: 160 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Flying (his take-off; the change into the bird is shared): the bone wings open, two heavy beats,
    // and he lifts off in a ring of grave-dust.
    fly: { loop: true, frames: [
      P(SP(5, 18, -90), { vfx: [...wing(1)], ms: 220 }),
      P(SP(5, 18, -90), BRIGHT, { vfx: [...wing(0)], ms: 160 }),
      P(SP(5, 18, -90), { dy: -2, vfx: [...wing(1, -2), ["ring", 13, 35, 8, 1, BONED, true], ["puff", 4, 34, 1], ["puff", 22, 34, 1]], ms: 160 }),
      P(SP(5, 18, -90), BRIGHT, { dy: -4, vfx: [...wing(0, -4), ["ring", 13, 35, 11, 2, DIRTL, true]], ms: 200 }),
      P(SP(5, 18, -90), { dy: -6, vfx: [...wing(1, -6)], ms: 220 }),
      P(SP(5, 18, -90), { dy: -5, vfx: [...wing(0, -5)], ms: 220 }),
      P(SP(5, 18, -90), { dy: -2, vfx: [...wing(1, -2)], ms: 200 }),
      { band: 1, vfx: [["puff", 6, 35, 1], ["puff", 20, 35, 1]], ms: 200 }, { ms: 500 },
    ] },
    // Editing: he hews a bone into shape on a stump with Grin's edge, chips flying.
    edit: { loop: true, cw: AW, frames: [0, 1, 2, 3, 4, 5].map((i) => P(SP(i % 2 ? 18 : 12, i % 2 ? 17 : 9, i % 2 ? 40 : -40), {
      head: [1, 1], blink: i === 5 ? 1 : 0, vfx: [...pix(30, 31, ["SSSSSSS", "sSssSsS", "sssssss", "s.sss.s"], { S: "#7a5a3a", s: "#5a3a22" }), ...bone(31, 29),
        ...(i % 2 ? [["dots", BONEM, 36, 26, 38, 24, 29, 25]] : [])], ms: i % 2 ? 140 : 220 })) },
    // Planning: he lays his trophies out on the ground in a battle line, a skull at a time, and points
    // Grin down the line; when it is set the skulls' eyes light.
    plan: { loop: true, cw: AW, frames: [0, 1, 2, 3].map((n) => P(SP(n === 3 ? 18 : 14, n === 3 ? 16 : 18, n === 3 ? 20 : 60), {
      head: [1, n % 2 ? 2 : 1], vfx: [...[31, 36, 41].slice(0, n).flatMap((x) => skull(x, 32, n === 3)), ...(n === 3 ? [["trail", 31, 31, 44, 31, GFD]] : [])],
      glow: n === 3 ? 1 : 0, ms: n === 3 ? 600 : 360 })) },
    // A helper sent: he whistles, and Rattle the bone crow hops in to the heap and starts to sort.
    // crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      { head: [1, -1], vfx: [...heap(0)], fx: [["note", 22, -4, BONEM]], ms: 260 },
      ...[56, 48, 40, 33].map((x, k) => ({ head: [1, 0], vfx: [...heap(0), ...crow(x, k, 26 - (k % 2) * 2)], ms: 130 })),
      { head: [1, 0], vfx: [...heap(0), ...crow(31, 0)], ms: 240 },
      P(BRIGHT, { head: [1, 1], vfx: [...heap(1), ...crow(31, 1)], ms: 260 }),
      { head: [1, 1], vfx: [...heap(0), ...crow(31, 0)], ms: 400 },
    ] },
    // The web: he blows a war horn and waits; far off, something answers.
    web: { loop: true, frames: [
      P(PLANT, HAND(22, 9), { head: [0, -1], vfx: warhorn(22, 5), ms: 240 }),
      P(PLANT, HAND(22, 9), BRIGHT, { head: [0, -1], vfx: [...warhorn(22, 5), ["arc", 26, 5, 4, -50, 50, GF, 1]], ms: 180 }),
      P(PLANT, HAND(22, 9), { head: [0, -1], vfx: [...warhorn(22, 5), ["arc", 26, 5, 8, -45, 45, GFD, 1]], ms: 180 }),
      P(PLANT, HAND(22, 9), { head: [0, -1], vfx: [...warhorn(22, 5), ["arc", 26, 5, 12, -40, 40, GFX, 1]], ms: 260 }),
      P(PLANT, HAND(19, 12), { head: [1, 0], vfx: [["arc", 33, 6, 3, 140, 220, GF, 1]], ms: 260 }),
      P(PLANT, HAND(19, 12), BLAZE, { head: [1, 0], vfx: [["arc", 33, 6, 3, 140, 220, GF, 1]], fx: [["star", 30, -4, GF2]], glow: 1, ms: 360 }),
      { blink: 1, ms: 200 },
    ] },

    // Context nearly full: turned to you, Grin stood beside him, he carries a load of grave-stones on
    // his shoulders; his knees give, sweat flies, and he sinks under it.
    heavy: { loop: true, frames: [0, 1, 2, 3].map((n) => { const y = n > 1 ? 1 : 0; return {
      side: "front", drop: DROPF, draw: [["weapon", 0, 17, RESTF], ["sleeve", 4, 13, 6, 1 + y, "duskS", null, 1], ["fist", 6, 1 + y, "leather"]],
      vfx: [...pix(4, -5 + y, ["..dddd...........", ".dGGGGd...dddd...", "dGGkGGgd.dGGGGd..", "dGkkkGgd.dGGkGgd.", "dGGkGGgd.dGkkkgd.", "dGGkGGgddddGkGgd.", "ddddddddddddddddd"], { d: "#3a3640", g: "#5e5a64", G: "#8e8a96", k: "#3a3640" }),
        ...(n > 1 ? [["dots", SWEAT, 23, 5, 6, 7]] : [])], ...(n > 1 ? { sink: { by: n - 1, above: 33 }, band: 1, ...COAL } : {}), dx: n === 3 ? 1 : 0, ms: n === 3 ? 500 : 360 }; }) },
    // A tool failed and the job goes on: a skull rolls under his boot; he lurches, catches himself on
    // Grin, kicks the skull away and stands tall again.
    stumble: { loop: false, frames: [
      { vfx: skull(19, 32), legs: [{ rows: [33, 35], cols: [13, 19], dx: 1 }], ms: 140 },
      P(SP(4, 19, -100), BRIGHT, { lean: 2, head: [2, 1], fx: [["bang", 13, -7]], vfx: [...skull(21, 32), ["puff", 18, 33, 1]], ms: 120 }),
      P(SP(4, 19, -95), { lean: 1, head: [1, 1], vfx: skull(22, 32), ms: 220 }),
      P(SP(5, 18, -90), RAGE, { head: [1, 2], vfx: skull(23, 32), ms: 240 }),
      P(SP(5, 18, -90), { legs: [{ rows: [33, 35], cols: [13, 19], dx: 2 }], vfx: [...skull(28, 30), ["dots", BONEM, 26, 33]], ms: 140 }),
      { blink: 1, ms: 140 }, { ms: 400 },
    ] },
    // Before he sleeps: a long stretch, Grin held across over his horns, one bone wing half open; the
    // horns droop onto his chest.
    yawn: { loop: false, frames: [
      { ms: 160 },
      P(SP(12, -1, 0), { head: [0, -1], lean: -1, blink: 1, vfx: [...wing(1)], ms: 600 }),
      P(SP(12, -2, 0), { head: [0, -1], lean: -1, blink: 1, vfx: [...wing(1), ["puff", 28, 8, 1]], ms: 300 }),
      P(COAL, { blink: 1, head: [1, 1], ms: 300 }),
      P(COAL, { head: [1, 2], band: 1, blink: 1, ms: 900 }),
    ] },
    // The user stopped him: turned to you, he slams the shield down before him and brings Grin across
    // it; the ember goes white.
    stopped: { loop: false, frames: [
      P(SPF(...STANDF, RESTF), { ms: 160 }),
      P(SPF(8, 15, -10), { vfx: [["puff", 17, 35, 1], ["puff", 25, 35, 1]], fx: [["bang", 13, -7]], ms: 220 }),
      P(SPF(9, 15, 0), BLAZE, { gear: [0, 1], glow: 1, ms: 400 }),
      P(SPF(9, 15, 0), BRIGHT, { gear: [0, 1], head: [0, 1], ms: 500 }),
      P(SPF(...STANDF, RESTF), { ms: 700 }),
    ] },
    // Out of turns until the plan resets: he sits out the wait whetting Grin's teeth, stroke by stroke,
    // the ember sinking lower as he goes.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(SP(16, 18, -20), k > 3 ? COAL : k > 1 ? {} : BRIGHT, {
      head: [1, 2], blink: k === 5 ? 1 : 0, vfx: [...whet(28 + (k % 2) * 3, 14), ...(k % 2 ? [["dots", BONEW, 33, 12]] : [])], ms: 420 })) },
    // The checks passed: turned to you, he thrusts Grin up and the ember sends ghost-fire up out of
    // his ribs like fireworks; he bellows.
    celebrate: { loop: false, frames: [
      P(SPF(...STANDF, RESTF), { ms: 120 }),
      P(SPF(4, 8, -90), BRIGHT, { dy: -1, ms: 160 }),
      P(SPF(4, 5, -90), BLAZE, { head: [0, -1], blink: 1, vfx: [["burst", 15, -6, 5, GF]], glow: 1, fx: [["note", 26, -5, GF]], ms: 200 }),
      P(SPF(4, 5, -90), BLAZE, { head: [0, -1], blink: 1, vfx: [["burst", 6, -4, 6, GFD], ["burst", 24, -3, 4, GF], ["dots", GF2, 12, -8, 18, -7, 30, -8]], glow: 1, fx: [["note", 29, -8, BONEM]], ms: 220 }),
      P(SPF(4, 8, -90), BRIGHT, { vfx: [["burst", 24, -3, 6, GFD], ["dots", GF, 14, -3, 28, -2, 9, -1]], fx: [["star", 15, -8, GREEN]], ms: 260 }),
      P(SPF(...STANDF, RESTF), { ms: 400 }),
    ] },
    // The checks failed: sirens. He hides Grin behind his back, plays an ordinary skeleton (the ember
    // and the eyes put out), and whistles.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => P(PLANT, { side: "bare" }, OUT, k ? { head: [0, -1], fx: k % 3 === 1 ? [["note", 22, -4, "#8a8494"]] : [] } : { head: [1, -1], fx: [["bang", 13, -8, SIREN]] },
      { vfx: [["dots", k % 2 ? SIREN : COP, 2, 2, 3, 2, 2, 3, 3, 3], ["dots", k % 2 ? COP : SIREN, 28, 2, 29, 2, 28, 3, 29, 3]], ms: 200 })) },
    // An answer about to run out of time: turned to you, he raps Grin's haft on the ground by a bone
    // hourglass running out, the ember beating amber.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => P(SPF(3, k % 2 ? 16 : 17, RESTF), k % 2 ? AMB : {}, {
      vfx: [...glass(27, 27, k), ...(k % 2 ? [] : [["puff", 6, 35, 1]])], fx: [B(13, -8)], ms: 200 })) },
    // His war camp at work beside him: Rattle, then the brazier, then the drummer.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  // His bird in the flight: the white-backed vulture, the ember showing through its ribs, bone-dust
  // falling behind.
  BIRDS[NAME] = {
    id: "gyps-africanus", edge: [GFD], essence: [GF, GFD], trail: [BONEM, GFD, GFX],
    colours: () => ({}),
    marks: () => {},
    aura: (nx, ny, w, f) => [["dots", GF, ...scatter(nx, ny + 3, w / 2 - 2, 5, 4, f % 5)], ["dots", BONEM, ...scatter(nx, ny + 5, w / 2, 6, 4, 50 + (f % 5))]],
  };
  HEADS[NAME] = { rows: [
    "rRooooo..", "rR.rooooO", ".rRhhhfhD", "..hhhhhDB", "...hhh.bB", "...wWw...",
  ], pal: { o: BONE, O: BONEM, r: "#4e4028", R: "#7e6a44", h: "#3a3236", f: GF, D: "#5a5258", B: "#d8d0d2", b: "#9a9298", w: "#ece4d4", W: "#bfb6a6" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
