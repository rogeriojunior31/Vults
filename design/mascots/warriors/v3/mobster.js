// Era IV. The Velvet Mobster's own clips: a boss who never hurries. He is himself before he is his gun:
// the drum gun comes out for a fight and a threat, and goes away (his "bare" view) when he reads, counts,
// waits or talks. The clips that speak to you turn him three-quarters to you (his "front" view, guns.js).
// Each clip has its own pose, prop and view, and moves through eased in-betweens from key poses.
// Who he is, in every clip: never in a hurry (a move starts soft, lands, and holds); the cigar is his
// voice (it brightens when he is pleased, smokes when he thinks, falls or dies only when he loses); chin
// level or up, down only when he loses or tires; one glove does the work while the other stays down;
// the gun only for a fight, a threat, his stance at rest and on the move.
{
  const NAME = "Velvet Mobster";
  const { BRASS, FLASH, WHITE, SMOKE, SMOKE2, EMBER, RED, INK, P, flash, shot, shell, smoke, bills, bang } = GK;
  const PAPER = "#e2e2e8", PAPERD = "#9a9aa6", BLUE = "#2e4a7a", BLUEL = "#9ab4e0", CAR = "#1e1e28", CARL = "#4a4a5e";
  const GOLDW = "#f2cc5a", LEAF = "#7e4e26", STEEL = "#3a3a46", STEELL = "#8a8a9a";

  // The fedora on its own, and the cigar with its ember (side view at x 19-22, front view at x 15-18).
  const HAT = (dy, dx = 0) => ({ moves: [{ chars: "hB", rows: [0, 5], cols: [5, 23], dx, dy }] });
  const CIGAR = (dy, dx = 0) => ({ moves: [{ chars: "GE", rows: [9, 9], cols: [14, 23], dx, dy }] });
  const NOCIGAR = { drop: { chars: "GE", rows: [9, 9], cols: [14, 23] } };
  const LIT = { E: FLASH }, HOT = { E: "#fff1a8" }, DIM = { E: "#b0502a" };
  // His gloved hands on bending jacket arms, from the left and the right shoulder; `up` shows the palm.
  const arm = (sx, sy, cols) => (x, y, up) => ({ drop: { chars: "aH", rows: [12, 20], cols },
    draw: [["sleeve", sx, sy, x, y, "suit", "shirt"], ["glove", x, y, "whiteH", up]] });
  const LH = arm(5, 13, [3, 6]), RH = arm(22, 13, [21, 25]);
  const ring = (x, y, r = 1, c = SMOKE) => ["ring", x, y, r + 1, r, c, false];
  // His views: the gun put away, or turned three-quarters to you (gunless too).
  const BARE = { side: "bare" }, FRONT = { side: "front" };
  const TIE = (dy) => ({ moves: [{ chars: "r", rows: [12, 16], cols: [12, 14], dx: 1, dy }] });
  const TAP = { rows: [32, 35], cols: [14, 20], dy: -2 };

  // A key pose: { view, lh, rh: [x, y, up], hat, cigar, ...any frame field }. `go` makes the eased
  // in-betweens from one pose to the next (hands, head, hat and band slide; a prop on both keys stays).
  const F = ({ view, lh, rh, hat, cigar, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {},
    hat ? HAT(hat) : {}, cigar ? CIGAR(cigar) : {}, rest);
  const RESTL = [4, 19], RESTR = [23, 19];
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    if (typeof p === "number" || typeof q === "number") return Math.round((p ?? 0) + ((q ?? 0) - (p ?? 0)) * t);
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const ease = (t) => t * t * (3 - 2 * t);
  const go = (a, b, n, ms = 70) => Array.from({ length: n }, (_, i) => {
    const t = ease((i + 1) / (n + 1));
    return F({ view: a.view, lh: mix(a.lh, b.lh, t, RESTL), rh: mix(a.rh, b.rh, t, RESTR), head: mix(a.head, b.head, t, [0, 0]),
      hat: mix(a.hat, b.hat, t, 0) || undefined, band: mix(a.band, b.band, t, 0) || undefined, lean: a.lean, legs: a.legs,
      // A prop held on both keys stays in hand through the move.
      vfx: a.vfx && b.vfx ? a.vfx : undefined, ms });
  });
  // A clip from key poses: each key's `in` is how many in-betweens lead to it (from the one before;
  // the first key's from the last, when it loops).
  const keys = (loop, ks) => {
    const out = [];
    ks.forEach((k, i) => {
      const prev = i ? ks[i - 1] : loop ? ks.at(-1) : null;
      if (prev && k.in) out.push(...go(prev, k, k.in, k.inMs));
      const { in: _n, inMs: _m, ...pose } = k;
      out.push(F(pose));
    });
    return { loop, frames: out };
  };
  const strip = (ks) => ks.map(({ in: _n, inMs: _m, ...p }) => p);

  // Attack: a drum-gun burst from the hip. The gun bucks, the muzzle flashes, a line of shots runs out
  // and the brass pours out of the side; he stops, and blows the smoke off the cigar.
  ACTIONS[NAME] = [
    { gear: [0, -1], recolor: LIT, ms: 160 },
    { gear: [-1, 0], recolor: HOT, vfx: [...flash(29, 20), shot(32, 20, 44), shell(19, 17)], ms: 60 },
    { gear: [0, 0], vfx: [shot(34, 20, 54), shell(20, 14), shell(18, 18)], ms: 60 },
    { gear: [-1, 0], recolor: HOT, vfx: [...flash(29, 20), shot(32, 20, 48), shell(21, 12), shell(19, 16)], ms: 60 },
    { gear: [0, 0], vfx: [shot(38, 20, 60), shell(22, 11), shell(20, 13)], ms: 60 },
    { gear: [-1, 0], recolor: HOT, vfx: [...flash(29, 20), shot(32, 20, 52), shell(23, 13), ["dots", WHITE, 58, 19, 60, 21]], ms: 60 },
    { vfx: [smoke(31, 20, 2), ["dots", FLASH, 57, 18, 61, 22, 59, 20], shell(23, 18), shell(21, 22)], ms: 120 },
    { vfx: [smoke(32, 19, 2), ["dots", BRASS, 17, 35, 19, 35, 21, 35, 23, 35, 20, 34]], ms: 200 },
    { head: [0, -1], recolor: LIT, vfx: [ring(25, 5), ["dots", BRASS, 17, 35, 19, 35, 21, 35, 23, 35, 20, 34]], ms: 260 },
    { head: [0, -1], vfx: [ring(26, 1, 2, SMOKE2)], ms: 300 },
  ];

  // Running a command: he runs, holding the hat on with one hand.
  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 12] }, front: { rows: [27, 35], cols: [14, 20] }, top: 20, dust: [7, 17], extra: LH(11, 3) };

  // Done: the job is finished. Gun away, he brushes the lapel twice with the back of one glove, as if a
  // speck of the job were still on it, and gives one slow nod; the ember brightens.
  DONE[NAME] = keys(false, [
    { view: BARE, ms: 160 },
    { view: BARE, rh: [15, 14], in: 2, ms: 120 },
    { view: BARE, rh: [12, 17], head: [0, 1], in: 1, inMs: 50, vfx: [["dots", SMOKE2, 10, 18, 9, 19]], ms: 110 },
    { view: BARE, rh: [15, 14], in: 1, ms: 120 },
    { view: BARE, rh: [12, 17], head: [0, 1], in: 1, inMs: 50, vfx: [["dots", SMOKE2, 10, 19, 8, 20]], ms: 140 },
    { view: BARE, head: [0, 1], in: 2, ms: 240 },
    { view: BARE, head: [0, 0], recolor: LIT, in: 1, ms: 600 },
  ]).frames;

  // Sleep: gun away, the hands folded on his belly, the fedora down over his eyes and the ember dim; he
  // breathes slow and his "z" is cigar smoke.
  SLEEP[NAME] = [
    F({ view: BARE, lh: [12, 20], rh: [16, 20], hat: 2, blink: 1, recolor: { E: "#8a3a1a" }, ms: 900 }),
    F({ view: BARE, lh: [12, 19], rh: [16, 19], hat: 2, band: -1, blink: 1, recolor: { E: EMBER }, fx: [["zs", 24, -2, SMOKE]], ms: 1100 }),
    F({ view: BARE, lh: [12, 19], rh: [16, 19], hat: 2, band: -1, blink: 1, recolor: { E: EMBER }, fx: [["zs", 24, -2, SMOKE], ["z", 27, -7, SMOKE2]], ms: 900 }),
    F({ view: BARE, lh: [12, 20], rh: [16, 20], hat: 2, blink: 1, recolor: { E: "#8a3a1a" }, vfx: [["dots", SMOKE2, 23, 7, 24, 5]], ms: 1100 }),
  ];

  // Approval: an offer you can't refuse. He turns to you and holds out a contract with a red seal; the
  // other glove brings a gold pen to the line and taps it, and the "!" burns over his hat.
  const contract = (x, y) => pix(x, y, ["pppppp", "pllllp", "pppppp", "plllpp", "pppppp", "pllpRp", "ppppRR"], { p: PAPER, l: PAPERD, R: RED });
  const pen = (x, y) => pix(x, y, ["Y", "k", "k"], { k: INK, Y: GOLDW });
  const offer = (x) => [...contract(12, 13), bang(13, -7, x ? FLASH : EMBER)];
  APPROVAL[NAME] = keys(true, [
    { view: FRONT, rh: [18, 17], lh: [9, 18], vfx: offer(0), ms: 300 },
    { view: FRONT, rh: [18, 17], lh: [12, 16], vfx: [...offer(1), ...pen(12, 13)], in: 1, glow: 1, ms: 220 },
    { view: FRONT, rh: [18, 17], lh: [13, 18], head: [0, 1], vfx: [...offer(0), ...pen(13, 15)], ms: 160 },
    { view: FRONT, rh: [18, 17], lh: [12, 16], vfx: [...offer(1), ...pen(12, 13)], glow: 1, ms: 200 },
    { view: FRONT, rh: [18, 17], lh: [13, 18], head: [0, 1], blink: 1, vfx: [...offer(0), ...pen(13, 15)], ms: 160 },
  ]).frames;

  // Search: gun away, he strikes a match on his thumbnail and holds it out low ahead, leaning in to peer
  // into the dark; the flame wavers and his eyes follow it.
  const match = (x, y, k) => [["dots", "#a46e3c", x, y + 1, x, y + 2], ["dots", k ? FLASH : WHITE, x, y], ["dots", k ? EMBER : FLASH, x, y - 1]];
  SEARCH[NAME] = keys(false, [
    { view: BARE, rh: [24, 17], ms: 140 },
    { view: BARE, rh: [26, 16], in: 1, vfx: [["dots", WHITE, 27, 15]], fx: [["spark", 28, 14, FLASH]], ms: 90 },
    { view: BARE, rh: [29, 15], lean: 1, head: [1, 1], vfx: match(29, 12, 0), glow: 1, ms: 300 },
    { view: BARE, rh: [29, 14], lean: 1, head: [2, 1], vfx: match(29, 11, 1), glow: 1, ms: 300 },
    { view: BARE, rh: [28, 15], lean: 1, head: [2, 2], vfx: match(28, 12, 0), glow: 1, ms: 300 },
    { view: BARE, rh: [29, 15], lean: 1, head: [1, 1], vfx: match(29, 12, 1), glow: 1, ms: 300 },
    { view: BARE, rh: [26, 17], head: [1, 1], in: 1, vfx: [["dots", SMOKE2, 28, 13, 29, 11, 29, 9]], ms: 300 },
  ]).frames;

  // Fail: his jaw drops, the cigar falls out of his beak, bounces off his shoes and goes out; his
  // shoulders sink and the hands hang.
  FAIL[NAME] = [
    F({ view: BARE, cigar: 1, ms: 140 }),
    F({ view: BARE, cigar: 6, head: [0, 1], ms: 80 }),
    F({ view: BARE, cigar: 13, head: [0, 1], ms: 80 }),
    F({ view: BARE, cigar: 20, head: [0, 1], ms: 80 }),
    F({ view: BARE, cigar: 25, head: [0, 2], ms: 80 }),
    F({ view: BARE, cigar: 23, head: [0, 2], ms: 90 }),
    F({ view: BARE, cigar: 25, head: [0, 2], band: 1, ms: 120 }),
    F({ view: BARE, cigar: 25, head: [0, 2], band: 1, recolor: { E: "#5a2a14" }, vfx: [["dots", SMOKE2, 21, 32, 22, 30]], ms: 700 }),
    F({ view: BARE, cigar: 25, head: [0, 2], band: 2, blink: 1, recolor: { E: "#3a2a24" }, ms: 800 }),
  ];

  // Hello: he turns to you, raises a glove to the brim and lifts the fedora, nods, and sets it back.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 140 },
    { view: FRONT, rh: [25, 12], in: 1, ms: 80 },
    { view: FRONT, rh: [21, 5], in: 1, ms: 90 },
    { view: FRONT, rh: [20, 2], hat: -2, ms: 120 },
    { view: FRONT, rh: [20, 1], hat: -3, head: [0, 1], recolor: LIT, ms: 360 },
    { view: FRONT, rh: [20, 1], hat: -3, head: [0, 1], blink: 1, ms: 140 },
    { view: FRONT, rh: [21, 5], in: 1, ms: 100 },
    { view: FRONT, rh: [25, 12], in: 1, ms: 80 },
    { view: FRONT, in: 1, ms: 420 },
  ]).frames;

  const paper = (x, y, k) => pix(x, y, ["pppppppp", "pllpplll", "pppppppp", k ? "pllllpll" : "plllplll", "pppppppp", "pllpllll", "pppppppp"], { p: PAPER, l: PAPERD });
  const blueprint = (n) => [...pix(22, 18, ["bbbbbbbbb", "bwbbbwbbb", "bwwwwwbbb", "bbbbbwbbb", "bbbbbwwwb", "bbbbbbbbb"], { b: BLUE, w: BLUEL }),
    ...(n > 0 ? [["dots", RED, 24, 20]] : []), ...(n > 1 ? [["dots", RED, 27, 21]] : []), ...(n > 2 ? [["dots", RED, 29, 22, 28, 21, 28, 23, 30, 21, 30, 23]] : [])];
  const cup = (x, y) => pix(x, y, ["WkkW", "wwwW", ".ww."], { w: "#f0f0f4", W: "#c8c8d4", k: "#5a3a24" });
  // A handset 3 px wide in two tones: a 1 px ink line was lost against the white face.
  const phone = pix(14, 4, [".kk", "kKk", "kk.", "kk.", "kk.", "kKk", ".kk"], { k: STEEL, K: STEELL });
  // Round dark glasses on the three-quarter face's eyes; lit, a glint runs across them.
  const shades = (glint) => [...pix(8, 7, ["kkkk.kkkk", ".kk...kk."], { k: "#14141c" }), ["dots", STEEL, 12, 7],
    ...(glint ? [["dots", WHITE, 9, 7, 15, 7]] : [])];
  // The thrown-down drum gun on the ground, a snub pistol, a handkerchief, the cigar seen end-on.
  const DOWN = { vfx: pix(4, 33, ["oo...mmmmmmmmmMnMnMn", "ooooommmmmmmmmmmmmmn", "......DDDD"], { o: "#6e4226", m: "#55555f", M: "#8a8a96", n: STEEL, D: "#b8bcc8" }) };
  const pistol = (x, y) => pix(x, y, ["k.", "k.", "kk", "kK"], { k: STEEL, K: STEELL });
  const hanky = (x, y) => pix(x, y, ["ww.", "wwW", ".WW"], { w: "#f4f4f8", W: "#c8c8d4" });
  const aimed = (x, y, hot) => pix(x, y, [".g.", "gEg", ".g."], { g: LEAF, E: hot ? "#fff1a8" : FLASH });
  // The gold pocket watch: open in his hand, or shut and swinging on its chain (k is -1, 0 or 1).
  const watch = (hand) => [["trail", 13, 18, 17, 14, BRASS], ...pix(17, 11, [".ggg.", "gwwwg", "gwkwg", "gwwwg", ".ggg."], { g: GOLDW, w: WHITE, k: INK }), ["dots", INK, hand ? 20 : 19, hand ? 13 : 12]];
  const swing = (k) => [["trail", 16, 19, 16 + k * 2, 23, BRASS], ...pix(15 + k * 2, 23, [".gg.", "gGGg", ".gg."], { g: GOLDW, G: BRASS })];
  // A hundred-dollar bill held under the three-quarter face's ember (x 18, row 9); it burns from the top.
  const hundred = (burn) => [...pix(16, 10 + burn, ["cccccc", "cCCccc", "cccccc"].slice(0, 3 - Math.min(burn, 2)), { c: "#5a9a50", C: "#8ac878" }),
    ...(burn ? [["dots", EMBER, 16, 10 + burn, 18, 10 + burn, 20, 10 + burn], ["dots", burn > 1 ? WHITE : FLASH, 17, 9 + burn, 19, 9 + burn, 18, 8 + burn]] : [])];

  // His crew, one for each running helper, each its own shape and its own job, all on one job: the
  // getaway. One helper is Shorty, the driver, who never leaves the wheel of the black sedan: the engine
  // idles, the exhaust puffs, he drums the wheel and flashes the lights. Two adds Bruno, the muscle, wide
  // and bald, who carries crates from the ground to the trunk. Three adds Slim, tall as a lamppost in a
  // long coat, on the corner with binoculars, watching the street both ways. The subagent clip is the
  // sedan pulling in with Shorty at the wheel; crew1-3 are the ones that came, at work. He leaves the
  // gun put away while they work.
  // The sedan facing him (to the left): Shorty's cap and beak in the front window, the trunk at the
  // right end (x + 15..17), headlight Y at the front.
  const SEDAN = { k: "#5a5a74", K: "#3a3a4c", g: "#8aa0c8", c: "#c8c8d4", w: "#14141c", W: "#8a8a96", n: "#6a4a32", r: "#e0c890", y: "#e8a030" };
  const sedan = (x, lights, lid) => [...pix(x, 22, [
    lid ? "..............KKK" : ".................",
    ".....kkkkkkk.....",
    "....kgggggggk....",
    "...kgnnggggggk...",
    "...kgryggggggk...",
    "..kggggggggggggk.",
    "kkkkkkkkkkkkkkkkk",
    "kKKKKKKKKKKKKKKKk",
    "Ycccccccccccccccc",
    "kKKKKKKKKKKKKKKKK",
    "kkKKKkkkkkkKKKkkk",
    ".KwWK.....KwWK...",
    "..ww.......ww....",
  ], { ...SEDAN, Y: lights ? "#fff1a8" : FLASH }), ...(lights ? [["dots", "#fff1a8", x - 1, 30, x - 2, 30, x - 3, 29, x - 3, 31]] : [])];
  const exhaust = (x, k) => ["dots", k ? SMOKE2 : SMOKE, x + 18 + k, 32 - k, x + 19 + k, 31 - k];
  const crate = (x, y) => pix(x, y, ["CCCC", "CcCc", "CCCC"], { C: "#8a5a30", c: "#5a3418" });
  // Bruno, facing left, bald and wide, the head low between the shoulders: "lift" bent over a crate on
  // the ground, "carry" with it on his shoulder, "drop" arms out over the trunk.
  const BRUNO = { w: "#e6e6ec", W: "#b4b4c0", e: INK, y: "#c8822a", s: "#6a5238", S: "#4a3826", h: WHITE, k: "#24242c", X: RED };
  const bruno = (x, pose) => {
    const top = pose === "lift" ? 18 : 16;
    const body = [
      "...wwww....", "..WwwwXw...", "yyewwwww...", "..wwwww....",
      ".sssssssss.", "sssssssssss", "sSsssssssSs", "sSsssssssSs",
      pose === "drop" ? "hhsssssssSs" : pose === "lift" ? "sSsssssssSs" : "sSsssssssSh",
      pose === "lift" ? "hSsssssssSs" : "sSsssssssSs", "..sssssss..", "..sss.sss..", "..sss.sss..", "..sss.sss..",
      "..SSS.SSS..", "..SSS.SSS..", "..SSS.SSS..", "..kkk.kkk..", ".kkkk.kkkk.",
    ];
    const out = pix(x, top, pose === "lift" ? body.slice(0, -1).concat([".kkkk.kkkk."]) : body, BRUNO);
    if (pose === "lift") out.push(...crate(x - 3, 31));
    if (pose === "carry") out.push(...crate(x + 6, 12));
    return out;
  };
  // Slim, facing right toward the street, as tall as the boss and half as wide: binoculars up and
  // sweeping, or lowered while he glances back.
  const SLIM = { h: "#3e4a3e", H: "#2a332a", w: "#e6e6ec", e: INK, y: "#c8822a", t: "#74747e", T: "#4e4e58", b: "#24242c", B: "#8aa0c8", k: "#24242c" };
  const slim = (x, look) => pix(x, 9, [
    "..hhh..", ".hhhhh.", "hhhhhhh", look === "back" ? "yyewww." : ".wwwbbB", look === "back" ? "..wwww." : ".wwwbbb", "..www..",
    ".ttttt.", ".tTttt.", ".tTtbt.", ".tTtbt.", ".tTttt.", ".tTttt.", ".tTttt.", ".tTttt.", ".tTttt.", ".tTttt.",
    ".tt.tt.", ".tt.tt.", "..T.T..", "..T.T..", "..T.T..", "..T.T..", "..T.T..", ".kk.kk.", "kkk.kkk",
  ].map((r, i) => (i >= 3 && i <= 4 && look === "left" ? r.replace("bbB", "bB.").replace("bbb", "bb.") : r)), SLIM);
  // n helpers on the beat f (0-7): Shorty idles every beat, Bruno a crate every 4, Slim sweeps every 2.
  const crew = (n, f) => [
    ...sedan(27, f === 3, n > 1 && (f === 6 || f === 7)), exhaust(27, f % 2),
    ...(f === 1 || f === 5 ? [["dots", FLASH, 30, 21, 32, 20]] : []),
    ...(n > 1 ? bruno(44, ["lift", "lift", "carry", "carry", "carry", "carry", "drop", "drop"][f]) : []),
    ...(n > 2 ? slim(54, ["right", "right", "left", "left", "right", "right", "back", "back"][f]) : []),
  ];
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) =>
    P(BARE, { blink: f === 5 ? 1 : 0, recolor: f === 0 ? LIT : {}, head: f >= 6 ? [1, 0] : undefined, vfx: crew(n, f), ms: 260 })) });

  UNIQUE[NAME] = {
    // Thinking: gun away, his near glove under his chin, the elbow propped on the other arm across his
    // belly; eyes up, a finger taps the beak, and the smoke climbs in one thin line.
    think: keys(true, [
      { view: BARE, rh: [21, 11], lh: [18, 19], head: [0, -1], vfx: [["dots", SMOKE, 23, 7]], ms: 460 },
      { view: BARE, rh: [21, 10], lh: [18, 19], head: [0, -1], vfx: [["dots", SMOKE, 23, 5, 23, 7]], ms: 160 },
      { view: BARE, rh: [21, 11], lh: [18, 19], head: [0, -1], vfx: [["dots", SMOKE, 23, 3, 23, 5]], ms: 160 },
      { view: BARE, rh: [21, 10], lh: [18, 19], head: [0, -1], blink: 1, vfx: [["dots", SMOKE, 24, 1, 23, 3]], ms: 160 },
      { view: BARE, rh: [21, 11], lh: [18, 19], head: [1, -1], recolor: LIT, in: 1, inMs: 120, vfx: [["dots", SMOKE, 24, -1, 24, 1], ["dots", SMOKE2, 25, -3]], ms: 700 },
    ]),
    // Reading: gun away, the morning paper open in both hands, his name in it again; the eyes run along
    // the lines, he licks a finger and a page turns.
    read: keys(true, [
      { view: BARE, lh: [17, 16], rh: [26, 16], head: [0, 1], vfx: paper(18, 11, 0), ms: 640 },
      { view: BARE, lh: [17, 16], rh: [26, 16], head: [1, 1], vfx: paper(18, 11, 0), ms: 640 },
      { view: BARE, lh: [17, 16], rh: [26, 16], head: [1, 1], blink: 1, vfx: paper(18, 11, 1), ms: 140 },
      { view: BARE, lh: [17, 16], rh: [25, 12], head: [1, 1], in: 1, vfx: paper(18, 11, 1), ms: 140 },
      { view: BARE, lh: [17, 16], rh: [26, 14], vfx: [...paper(18, 11, 1), ["dots", PAPER, 25, 10, 26, 9, 27, 10, 26, 11]], ms: 120 },
      { view: BARE, lh: [17, 16], rh: [26, 16], in: 1, vfx: paper(18, 11, 0), ms: 300 },
    ]),
    // Asking: he opens both palms ("so?"), the shoulders go up, and one long puff hangs as a "?".
    question: keys(true, [
      { view: BARE, ms: 260 },
      { view: BARE, lh: [1, 17, 1], rh: [27, 17, 1], band: -1, head: [1, 0], in: 2, recolor: HOT, vfx: [["dots", SMOKE, 24, 6]], ms: 180 },
      { view: BARE, lh: [1, 17, 1], rh: [27, 17, 1], band: -1, head: [1, 0], vfx: [["dots", SMOKE, 24, 2, 25, 2, 26, 2, 26, 3]], ms: 180 },
      { view: BARE, lh: [2, 18, 1], rh: [26, 18, 1], head: [1, 1], vfx: [["dots", SMOKE, 24, 0, 25, 0, 26, 0, 26, 1, 25, 2], ["dots", SMOKE2, 25, 4]], ms: 600 },
      { view: BARE, lh: [2, 18, 1], rh: [26, 18, 1], head: [1, 1], blink: 1, vfx: [["dots", SMOKE2, 24, -1, 25, -1, 26, -1, 26, 0, 25, 1, 25, 3]], ms: 160 },
      { view: BARE, in: 2, ms: 200 },
    ]),
    // Listening (your voice): turned to you, he leans back and steeples his gloves at his chest, the way a
    // boss hears a man out; he nods slowly, and the ember brightens when a word lands.
    listen: keys(true, [
      { view: FRONT, lh: [13, 15], rh: [15, 15], head: [0, -1], ms: 600 },
      { view: FRONT, lh: [13, 15], rh: [15, 15], in: 1, inMs: 120, ms: 300 },
      { view: FRONT, lh: [13, 15], rh: [15, 15], head: [0, -1], in: 1, inMs: 120, recolor: LIT, ms: 500 },
      { view: FRONT, lh: [13, 15], rh: [15, 15], head: [0, -1], blink: 1, ms: 130 },
      { view: FRONT, lh: [13, 14], rh: [15, 14], head: [0, -1], vfx: [["dots", SMOKE2, 20, 7, 20, 5]], ms: 500 },
    ]),
    // Speaking: turned to you, the cigar bobs with every word, each word comes out in a puff and his glove
    // chops the air to make the point.
    speak: keys(true, [
      { view: FRONT, cigar: -1, rh: [24, 16], fx: [["talk", 20, -6, SMOKE]], vfx: [smoke(20, 8)], ms: 150 },
      { view: FRONT, rh: [25, 11], in: 1, fx: [["talk", 20, -6, SMOKE2]], ms: 120 },
      { view: FRONT, cigar: -1, rh: [24, 16], in: 1, recolor: LIT, fx: [["talk", 20, -6, SMOKE]], vfx: [smoke(21, 7)], ms: 150 },
      { view: FRONT, rh: [25, 13], blink: 1, ms: 110 },
      { view: FRONT, rh: [24, 17], in: 1, ms: 320 },
    ]),
    // Dancing: gun away, a slow swing step side to side, the fedora tipped with it and a glove up on
    // each beat.
    dance: { loop: true, frames: [0, 1, 2, 3].flatMap((k) => {
      const up = k % 2 ? { rh: [26, 8] } : { lh: [1, 8] }, side = k % 2 ? 1 : -1;
      const step = { rows: [27, 35], cols: k % 2 ? [6, 12] : [14, 20], dx: -side };
      return [
        F({ view: BARE, ...(k % 2 ? { rh: [25, 13] } : { lh: [2, 13] }), dx: [0, 1, 0, -1][k], ms: 90 }),
        F({ view: BARE, ...up, ...HAT(0, side), dx: [0, 1, 0, -1][k], legs: [step], recolor: k % 2 ? LIT : {},
          fx: k === 1 ? [["note", 26, -4, RED]] : k === 3 ? [["note", 1, -3, RED]] : [], ms: 200 }),
      ];
    }) },
    // Swallowing (a dropped file): gun away, an espresso, pinkie out, tipped back in one go.
    swallow: keys(false, [
      { view: BARE, rh: [24, 15], vfx: cup(23, 12), ms: 260 },
      { view: BARE, rh: [24, 12], in: 1, vfx: cup(23, 9), ms: 120 },
      { view: BARE, rh: [24, 11], head: [0, -1], lean: -1, ...NOCIGAR, vfx: [...pix(23, 7, ["w.", "ww", "wW"], { w: "#f0f0f4", W: "#c8c8d4" })], ms: 300 },
      { view: BARE, rh: [24, 15], in: 1, vfx: cup(23, 12), ms: 160 },
      { view: BARE, band: 1, in: 1, ms: 180 }, { view: BARE, blink: 1, ms: 160 }, { view: BARE, recolor: LIT, ms: 400 },
    ]),
    // Preening: turned to you, he straightens the tie at the knot with both gloves, smooths the lapels
    // down, and the tie pin catches the light.
    preen: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, ...TIE(0), lh: [12, 13], rh: [16, 13], head: [0, 1], in: 2, ms: 200 },
      { view: FRONT, lh: [13, 12], rh: [15, 12], head: [0, 1], ms: 200 },
      { view: FRONT, lh: [9, 16], rh: [18, 16], in: 1, ms: 120 },
      { view: FRONT, lh: [9, 20], rh: [19, 20], in: 1, ms: 160 },
      { view: FRONT, recolor: LIT, in: 1, fx: [["star", 13, 14, WHITE]], ms: 320 },
      { view: FRONT, blink: 1, ms: 140 }, { view: FRONT, ms: 400 },
    ]),
    // Startled: the cigar shoots straight up out of his beak, he jumps, and catches it in his teeth.
    startle: { loop: false, frames: [
      { ...CIGAR(-3), dy: -1, fx: [["bang", 14, -8, FLASH]], ms: 70 },
      { ...CIGAR(-8), dy: -2, fx: [["bang", 14, -8, FLASH]], ms: 90 },
      { ...CIGAR(-12), dy: -2, fx: [["bang", 14, -8, FLASH]], ms: 120 },
      { ...CIGAR(-10), dy: -1, ms: 90 },
      { ...CIGAR(-5), ms: 80 },
      { recolor: HOT, band: 1, ms: 120 }, { recolor: HOT, ms: 240 }, { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Basking at dawn: turned to the light, he slips on round dark glasses and stands still in the sun; a
    // glint runs across the lenses.
    sun: keys(true, [
      { view: FRONT, rh: [21, 16], vfx: pix(20, 14, ["kk.kk"], { k: "#14141c" }), ms: 300 },
      { view: FRONT, rh: [19, 9], in: 2, vfx: pix(13, 7, ["kk.kk"], { k: "#14141c" }), ms: 160 },
      { view: FRONT, rh: [18, 8], blink: 1, vfx: shades(0), ms: 160 },
      { view: FRONT, in: 2, vfx: shades(0), recolor: LIT, ms: 1200 },
      { view: FRONT, vfx: shades(1), ms: 140 },
      { view: FRONT, vfx: [...shades(0), ["dots", SMOKE2, 19, 6, 20, 4]], ms: 1200 },
      { view: FRONT, rh: [21, 16], in: 2, vfx: pix(20, 14, ["kk.kk"], { k: "#14141c" }), ms: 300 },
    ]),
    // Threatening: he swings the drum gun up level and racks it, the tie flaring red and the ember burning.
    threat: { loop: true, frames: [
      { gear: [0, -1], recolor: { E: "#fff1a8", r: RED }, glow: 1, ms: 300 },
      { gear: [-1, -1], recolor: { E: "#fff1a8", r: RED }, glow: 1, ms: 60 },
      { gear: [-2, -1], recolor: { E: "#fff1a8", r: RED }, glow: 1, fx: [["spark", 20, 18, FLASH]], ms: 90 },
      { gear: [0, -1], dx: 1, recolor: { E: "#fff1a8", r: RED }, glow: 1, fx: [["vein", 21, -7, RED]], ms: 90 },
      { gear: [0, -1], head: [0, 1], recolor: { E: FLASH, r: RED }, ms: 400 },
    ] },
    // Gaping (a file held over him): he takes the fedora off by the brim, turns it over and holds it out in
    // both gloves to catch it, looking up.
    gape: keys(true, [
      { view: FRONT, rh: [20, 4], ms: 180 },
      { view: FRONT, lh: [8, 19], rh: [20, 19], hat: 14, head: [0, -1], ms: 420 },
      { view: FRONT, lh: [8, 20], rh: [20, 20], hat: 15, head: [0, -1], ms: 300 },
      { view: FRONT, lh: [8, 19], rh: [20, 19], hat: 14, head: [0, -1], blink: 1, ms: 160 },
      { view: FRONT, lh: [8, 19], rh: [20, 19], hat: 14, head: [0, -1], ms: 420 },
    ]),
    // Taking off: on a cloud of cigar smoke, the hat held on.
    fly: { loop: true, frames: GK.rise([ring(24, 4)]).map((f) => P(LH(11, 3), f)) },
    // Editing: turned to you, gun away, he counts a stack of bills, thumbing them over one by one.
    edit: { loop: true, frames: [0, 1, 2, 3].flatMap((k) => [
      F({ view: FRONT, lh: [11, 19], rh: [16, 18], head: [0, 1], vfx: [...bills(10, 19, 12, 19)], ms: 90 }),
      F({ view: FRONT, lh: [11, 19], rh: [17, 15], head: [0, 1], blink: k === 3 ? 1 : 0, vfx: [...bills(10, 19, 12, 19), ...bills(17 + (k % 2), 14 - k)], ms: 150 }),
    ]) },
    // Planning: gun away, the blueprint of a bank spread out; he marks the way in with red, and the last
    // mark is the vault.
    plan: keys(true, [0, 1, 2, 3, 3].map((n, k) => ({ view: BARE, rh: [22 + n * 2 + 1, 19 + (n === 1 ? 1 : n === 2 ? 2 : 3)], in: 1, head: [1, 2],
      blink: k === 4 ? 1 : 0, recolor: n === 3 ? LIT : {}, vfx: blueprint(n), ms: k === 3 ? 420 : 300 }))),
    // A helper sent: gun away, a snap of the fingers, and the black sedan pulls in from the street with
    // Shorty at the wheel, brakes beside him, flashes the lights and idles: this is where crew1 picks up.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [25, 11], head: [1, 0], ms: 160 }),
      F({ view: BARE, rh: [25, 9], head: [1, 0], fx: [["spark", 26, 7, WHITE]], ms: 200 }),
      F({ view: BARE, head: [1, 0], vfx: sedan(62), ms: 110 }),
      F({ view: BARE, head: [1, 0], vfx: [...sedan(52), ["dots", SMOKE2, 72, 32]], ms: 110 }),
      F({ view: BARE, head: [1, 0], vfx: [...sedan(43), smoke(63, 32)], ms: 120 }),
      F({ view: BARE, head: [1, 0], vfx: [...sedan(35), smoke(55, 32)], ms: 150 }),
      F({ view: BARE, head: [1, 0], vfx: [...sedan(28), smoke(47, 33), ["dots", SMOKE2, 30, 34, 32, 35]], ms: 200 }),
      F({ view: BARE, head: [1, 0], vfx: [...sedan(27, true), exhaust(27, 0)], ms: 260 }),
      F({ view: BARE, recolor: LIT, vfx: [...sedan(27), exhaust(27, 1)], ms: 400 }),
      F({ view: BARE, blink: 1, vfx: [...sedan(27), exhaust(27, 0)], ms: 300 }),
    ] },
    // The web: gun away, he makes a call. The line rings out far away, and an answer comes back.
    web: { loop: true, frames: [
      F({ view: BARE, lh: [14, 9], head: [-1, 0], vfx: [...phone], ms: 260 }),
      F({ view: BARE, lh: [14, 9], head: [-1, 0], vfx: [...phone, ["arc", 26, 0, 3, -50, 50, SMOKE, 1]], ms: 180 }),
      F({ view: BARE, lh: [14, 9], head: [-1, 0], vfx: [...phone, ["arc", 28, 0, 5, -50, 50, SMOKE2, 1]], ms: 180 }),
      F({ view: BARE, lh: [14, 9], head: [-1, 0], vfx: [...phone], ms: 260 }),
      F({ view: BARE, lh: [14, 9], head: [-1, 1], recolor: LIT, vfx: [...phone, ["arc", 30, 0, 3, 130, 230, FLASH, 1]], fx: [["star", 31, -4, FLASH]], ms: 320 }),
      F({ view: BARE, lh: [14, 9], blink: 1, vfx: [...phone], ms: 240 }),
    ] },

    // Context nearly full: the job got heavy. Turned to you, he slumps, loosens the tie and mops his brow
    // with a handkerchief; a drop of sweat, a long sigh, the ember low.
    heavy: keys(true, [
      { view: FRONT, ...TIE(1), head: [0, 1], band: 1, recolor: DIM, ms: 520 },
      { view: FRONT, ...TIE(1), lh: [7, 9], head: [0, 1], band: 1, in: 2, vfx: hanky(5, 6), ms: 260 },
      { view: FRONT, ...TIE(1), lh: [8, 8], head: [0, 1], band: 1, vfx: hanky(6, 5), ms: 200 },
      { view: FRONT, ...TIE(1), lh: [7, 9], head: [0, 1], band: 1, vfx: hanky(5, 6), ms: 200 },
      { view: FRONT, ...TIE(1), lh: [8, 8], head: [0, 1], band: 1, vfx: hanky(6, 5), ms: 260 },
      { view: FRONT, ...TIE(1), head: [0, 2], band: 2, in: 2, recolor: DIM, fx: [["drop", 18, 6]], ms: 800 },
      { view: FRONT, ...TIE(1), head: [0, 2], band: 2, blink: 1, recolor: DIM, fx: [["drop", 18, 7]], ms: 160 },
      { view: FRONT, ...TIE(1), head: [0, 1], band: 1, recolor: DIM, vfx: [["dots", SMOKE2, 19, 7, 20, 5, 20, 3]], ms: 1000 },
    ]),
    // A tool failed and the job goes on: the drum runs dry. Click, click; he lifts the gun and glares at
    // it, throws it on the ground, and draws a snub pistol from inside the jacket.
    stumble: { loop: false, frames: [
      { gear: [0, -1], recolor: LIT, ms: 140 },
      { gear: [0, -1], vfx: [["dots", SMOKE2, 31, 19, 32, 18]], fx: [["dot", 33, 15]], ms: 220 },
      { gear: [0, -1], vfx: [["dots", SMOKE2, 31, 19]], fx: [["dot", 33, 15], ["dot", 35, 14]], ms: 220 },
      { gear: [0, -2], head: [1, 1], ms: 90 },
      { gear: [0, -3], head: [1, 1], fx: [["vein", 21, -5, RED]], ms: 380 },
      { gear: [1, 2], head: [1, 2], ms: 60 },
      { gear: [2, 6], head: [1, 2], ms: 60 },
      { gear: [3, 11], head: [1, 2], vfx: [smoke(10, 34, 2), smoke(22, 34, 2)], ms: 160 },
      F({ view: BARE, ...DOWN, rh: [24, 15], head: [1, 1], vfx: [...DOWN.vfx, ["dots", SMOKE2, 8, 33, 25, 33]], ms: 160 }),
      F({ view: BARE, rh: [19, 15], head: [1, 1], vfx: DOWN.vfx, ms: 120 }),
      F({ view: BARE, rh: [23, 11], vfx: [...DOWN.vfx, ...pistol(23, 8)], ms: 120 }),
      F({ view: BARE, rh: [24, 9], vfx: [...DOWN.vfx, ...pistol(24, 6)], ms: 220 }),
      F({ view: BARE, rh: [24, 9], recolor: LIT, vfx: [...DOWN.vfx, ...pistol(24, 6), ["dots", SMOKE2, 25, 3, 26, 1]], ms: 700 }),
    ] },
    // Before he sleeps: a slow stretch, arms up and beak open round the cigar, then the fedora slides down
    // a notch at a time and the ember goes out with one last thread of smoke.
    yawn: keys(false, [
      { view: BARE, ms: 200 },
      { view: BARE, lh: [3, 6], rh: [25, 6], lean: -1, head: [0, -1], in: 2, moves: [{ chars: "b", rows: [8, 9], cols: [22, 26], dy: 1 }], ms: 520 },
      { view: BARE, lh: [3, 6], rh: [25, 6], lean: -1, head: [0, -1], blink: 1, moves: [{ chars: "b", rows: [8, 9], cols: [22, 26], dy: 1 }], vfx: [smoke(26, 5)], ms: 420 },
      { view: BARE, hat: 1, in: 2, recolor: DIM, ms: 380 },
      { view: BARE, hat: 1, cigar: 1, blink: 1, recolor: DIM, ms: 480 },
      { view: BARE, hat: 2, cigar: 1, blink: 1, band: 1, recolor: { E: "#8a3a1a" }, vfx: [["dots", SMOKE2, 24, 7, 24, 5, 25, 3]], ms: 760 },
    ]),
    // The user stopped him mid-sentence. He turns to you, puts up a palm ("alright, alright"), lets the
    // smoke out in a huff and shrugs.
    stopped: keys(false, [
      { view: FRONT, ms: 120 },
      { view: FRONT, rh: [24, 8, 1], in: 2, ms: 140 },
      { view: FRONT, rh: [24, 7, 1], blink: 1, ms: 160 },
      { view: FRONT, rh: [24, 7, 1], vfx: [smoke(20, 10), smoke(22, 12)], ms: 380 },
      { view: FRONT, lh: [2, 17, 1], rh: [26, 17, 1], band: -1, head: [0, -1], in: 2, ms: 320 },
      { view: FRONT, recolor: LIT, in: 2, ms: 420 },
    ]),
    // Out of turns until the plan resets: he reads his gold pocket watch, snaps it shut and lets it swing
    // on its chain from his glove while a shoe taps.
    waiting: { loop: true, frames: [
      F({ view: BARE, lh: [17, 15], head: [1, 1], vfx: watch(0), ms: 700 }),
      F({ view: BARE, lh: [17, 15], head: [1, 1], vfx: watch(1), ms: 700 }),
      F({ view: BARE, lh: [17, 15], head: [1, 1], blink: 1, vfx: watch(1), ms: 140 }),
      F({ view: BARE, lh: [16, 17], head: [1, 1], vfx: swing(0), fx: [["dot", 20, 12]], ms: 200 }),
      ...[-1, 0, 1, 0].map((k, i) => F({ view: BARE, lh: [16, 18], vfx: swing(k), legs: i % 2 ? [] : [TAP], ms: 200 })),
      F({ view: BARE, lh: [17, 16], head: [1, 1], vfx: watch(0), ms: 120 }),
    ] },
    // The checks passed. Turned to you, he lights a fresh cigar off a burning hundred-dollar bill and
    // blows a ring that rises and widens.
    celebrate: keys(false, [
      { view: FRONT, rh: [22, 16], vfx: hundred(0).map((v) => v), ms: 200 },
      { view: FRONT, rh: [22, 11], in: 2, vfx: hundred(0), ms: 300 },
      { view: FRONT, rh: [22, 11], vfx: hundred(1), ms: 220 },
      { view: FRONT, rh: [22, 11], recolor: HOT, vfx: hundred(2), glow: 1, ms: 260 },
      { view: FRONT, rh: [22, 12], recolor: HOT, vfx: hundred(3), ms: 220 },
      { view: FRONT, in: 2, recolor: LIT, vfx: [["dots", SMOKE2, 21, 18, 21, 26]], ms: 200 },
      { view: FRONT, recolor: HOT, glow: 1, vfx: [ring(20, 5)], ms: 300 },
      { view: FRONT, vfx: [ring(19, 0, 2)], ms: 300 },
      { view: FRONT, recolor: LIT, vfx: [ring(18, -5, 3, SMOKE2)], ms: 360 },
      { view: FRONT, blink: 1, ms: 120 }, { view: FRONT, ms: 400 },
    ]),
    // The checks failed: sirens. Turned to you, red and blue sweep over him; he pulls the brim low, the
    // ember goes dark, his eyes slide side to side and he backs off half a step.
    cops: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: FRONT, hat: 1, rh: k ? [20, 4] : undefined,
      dx: k === 1 || k === 2 ? -1 : 0, recolor: { E: "#5a2a14" },
      moves: [{ chars: "ky", rows: [7, 7], cols: [8, 20], dx: k < 2 ? -1 : 1 }],
      lamp: { x: k % 2 ? 34 : -6, y: 14, r: 16, c: k % 2 ? "#4a7aff" : "#ff3a3a" }, ms: 260,
    })) },
    // An answer about to run out of time. Turned to you, he takes the cigar out of his beak and jabs it at
    // you, ember first, twice; a shoe taps, and the "!" burns over his hat.
    hurry: (() => {
      const held = (x, y, hot) => pix(x, y, ["ggE"], { g: LEAF, E: hot ? "#fff1a8" : FLASH });
      return keys(true, [
        { view: FRONT, ...NOCIGAR, rh: [24, 14], vfx: [...held(26, 13, 0), bang(13, -7, EMBER)], ms: 240 },
        { view: FRONT, ...NOCIGAR, rh: [27, 12], vfx: [...held(29, 11, 1), bang(13, -7, FLASH)], glow: 1, ms: 120 },
        { view: FRONT, ...NOCIGAR, rh: [24, 14], legs: [TAP], vfx: [...held(26, 13, 0), ["dots", SMOKE2, 28, 11], bang(13, -7, EMBER)], ms: 160 },
        { view: FRONT, ...NOCIGAR, rh: [27, 12], vfx: [...held(29, 11, 1), bang(13, -7, FLASH)], glow: 1, ms: 120 },
        { view: FRONT, ...NOCIGAR, rh: [24, 14], legs: [TAP], vfx: [...held(26, 13, 0), ["dots", SMOKE2, 28, 10, 29, 8], bang(13, -7, EMBER)], ms: 300 },
      ]);
    })(),
    // His crew at work beside him: Shorty, then Bruno, then Slim.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = GK.bird("trigonoceps");
  HEADS[NAME] = { rows: [
    "...hhh...", ".hhhhhhh.", "..wwwwww.", ".wwwwkycc", ".wwwwwwbb", "...wHw...",
  ], pal: { h: "#34344a", w: "#e6e6ec", k: INK, y: "#c8822a", c: "#7090c4", b: "#e07a84", H: "#e6e6ec" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
