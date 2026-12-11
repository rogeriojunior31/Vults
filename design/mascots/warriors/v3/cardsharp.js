// Era IV. The Riverboat Cardsharp's own clips: a gambler off the river steamers, smooth and never in a
// hurry. Who he is, in every clip: the cards are his hands (a fan of them always in his left glove, and
// whatever he does, a card turns up in it: flicked, tapped, peeked at, dealt); he smiles behind the
// visor and gives nothing away (his one tell is the green visor, tipped up when he is friendly, pulled
// down when he means it); the derringer lives up his right sleeve and comes out only when it must
// (action, threat, startle, stumble). He plays the odds: chips, coins, a roulette wheel, a deck that
// always has the ace in it. His helpers are the riverboat's own card room: a frog croupier, a ferret
// dealer and a pelican banker.
{
  const NAME = "Riverboat Cardsharp";
  const { BRASS, BRASS2, FLASH, WHITE, SMOKE, SMOKE2, RED, GOLD, INK, P, flash, smoke, coins, bang } = GK;
  const CARDW = "#fafafc", CARDE = "#cacad2", PIP = "#c8302a", BACK = "#2a4a8a", JADE = "#7ad8a8", JADE2 = "#3ea67a";
  const FELT = "#2a7458", FELT2 = "#1a4a3a", WOOD = "#7e4e26", WHISKY = "#d08a20", GLASS = "#cacad2";
  const CHIPR = "#dc4a3a", CHIPB = "#4a7ad8", CHIPG = "#5a9a50";

  // A card: face up (white, a red pip, or `pip` given), its back (blue), or on edge (k = 1, a sliver).
  const card = (x, y, k = 0, pip = PIP) => k === 1 ? [["dots", CARDE, x, y, x, y + 1, x, y + 2]]
    : pix(x, y, k === 2 ? ["bb", "bW", "bb"] : ["WW", "Wp", "WW"], { W: CARDW, p: pip, b: BACK });
  // A card lying flat on a table, face up or down.
  const laid = (x, y, up) => pix(x, y, up ? ["WWW", "WpW"] : ["bbb", "bWb"], { W: CARDW, p: PIP, b: BACK });
  // The fan of cards held up in a drawn glove at (x, y).
  const fanAt = (x, y) => pix(x - 3, y - 4, [".W.W.W.", "WWqWWqW", "WpWWWpW", ".WWWWW."], { W: CARDW, p: PIP, q: INK });
  // The deck squared in a glove, its back up.
  const deck = (x, y) => pix(x - 1, y - 2, ["bbb", "bbb"], { b: BACK });
  const chip = (x, y, c = CHIPR) => pix(x, y, [".c.", "cWc", ".c."], { c, W: CARDW });
  const chips = (x, n) => Array.from({ length: n }, (_, i) => ["dots", [CHIPR, CHIPB, CHIPG][i % 3], x, 34 - i, x + 1, 34 - i, x + 2, 34 - i]);
  // The derringer in a glove, pointing right, or spun (k = 1, down).
  const DER = { m: "#8a92a4", M: "#b8c0d0", P: "#d2ccd8", k: INK };
  const der = (x, y, k = 0) => pix(x - 1, y - 1, k ? ["PP", "PP", "mm", "mM"] : ["mmmM", "PP..", "PP.."], DER);

  // His left arm drawn: the fan leaves the drawing and the coat closes where it was. His right arm drawn:
  // the hand that holds the derringer leaves (so the derringer view is never drawn under a drawn arm).
  // Black sleeves (the coat, a step lit), red cuffs, tan gloves; `up` shows the palm.
  const FANOUT = [{ chars: "WpqaH", rows: [12, 18], cols: [0, 5] }, { chars: "WpqaH", rows: [12, 18], cols: [6, 9], to: "c" }];
  const LH = (x, y, up) => ({ drop: FANOUT, draw: [["sleeve", 8, 12, x, y, "ink", "red", 1], ["glove", x, y, "tan", up]] });
  const RH = (x, y, up) => ({ drop: { chars: "Ha", rows: [19, 20], cols: [20, 21] }, draw: [["sleeve", 19, 12, x, y, "ink", "red", 1], ["glove", x, y, "tan", up]] });
  const BARE = { side: "bare" }, FRONT = { side: "front" }, POINT = { side: "point" };
  const RESTL = [5, 17], RESTR = [21, 20];
  const TAP = { rows: [29, 35], cols: [16, 20], dy: -2 };
  // The visor: tipped up (friendly) or pulled down (he means it).
  const VISOR = (d) => ({ moves: [{ chars: "Ee", rows: [5, 6], cols: [7, 23], dy: d }] });
  const SHUT = { recolor: { k: "#9a5a10" } };

  // A key pose: { view, lh, rh: [x, y, up], shut: 1 (eyes shut), ...any frame field }; `go` makes the
  // in-betweens. His are smooth: two in-betweens where another hand would snap.
  const F = ({ view, lh, rh, shut, ...rest }) => P(view ?? {}, lh ? LH(...lh) : {}, rh ? RH(...rh) : {}, shut ? SHUT : {}, rest);
  const mix = (a, b, t, rest) => {
    if (!a && !b) return undefined;
    const p = a ?? rest, q = b ?? rest;
    if (typeof p === "number" || typeof q === "number") return Math.round((p ?? 0) + ((q ?? 0) - (p ?? 0)) * t);
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
  };
  const go = (a, b, n, ms = 70) => Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / (n + 1);
    return F({ view: a.view, lh: mix(a.lh, b.lh, t, RESTL), rh: mix(a.rh, b.rh, t, RESTR), head: mix(a.head, b.head, t, [0, 0]),
      band: mix(a.band, b.band, t, 0) || undefined, shut: t < 0.5 ? a.shut : b.shut, vfx: a.keep && b.keep ? a.vfx : undefined, ms });
  });
  const keys = (loop, ks) => {
    const out = [];
    ks.forEach((k, i) => {
      const prev = i ? ks[i - 1] : loop ? ks.at(-1) : null;
      if (prev && k.in) out.push(...go(prev, k, k.in, k.inMs));
      const { in: _n, inMs: _m, keep: _k, ...pose } = k;
      out.push(F(pose));
    });
    return { loop, frames: out };
  };

  // Attack: a card flicked high off the fan, the derringer out of his sleeve, one shot, and the card
  // bursts in the air; the pieces flutter down and he puts the derringer away.
  ACTIONS[NAME] = [
    { ms: 260 },
    { gear: [0, -1], vfx: card(5, 10), ms: 120 },
    { vfx: card(8, 6, 1), ms: 80 },
    P(POINT, { vfx: card(15, 2), ms: 80 }),
    P(POINT, { vfx: card(23, 0, 1), ms: 80 }),
    P(POINT, { vfx: card(31, 2), ms: 80 }),
    P(POINT, { dx: -1, vfx: [...card(38, 5, 1), ...flash(29, 12), ["trail", 31, 11, 37, 7, BRASS2]], ms: 60 }),
    P(POINT, { vfx: [["burst", 39, 6, 3, PIP], ["dots", CARDW, 36, 4, 42, 8, 37, 9]], ms: 90 }),
    P(POINT, { vfx: [["dots", CARDW, 35, 8, 43, 11, 38, 13], ["dots", PIP, 40, 9, 37, 11], smoke(30, 11, 1)], ms: 130 }),
    P(POINT, { head: [1, 0], vfx: [["dots", CARDW, 34, 14, 43, 17, 38, 19], ["dots", SMOKE, 30, 9, 31, 8]], ms: 200 }),
    P(POINT, { head: [1, 0], vfx: [["dots", CARDW, 34, 22, 42, 25, 38, 27], ["dots", SMOKE2, 31, 6]], ms: 240 }),
    { vfx: [["dots", CARDW, 34, 34, 42, 34, 38, 34]], ms: 600 },
  ];

  // Idle: a card thumbed off the fan, tossed up end over end and caught back into the fan; then the fan
  // closes and opens again with a riffle.
  IDLE[NAME] = idleOf([
    { gear: [0, -1], ms: 140 },
    { gear: [0, -2], vfx: card(5, 10), ms: 120 },
    { vfx: card(4, 7, 1), ms: 100 },
    { vfx: card(4, 5, 2), ms: 120 },
    { vfx: card(4, 8, 1), ms: 100 },
    { gear: [0, -1], ms: 160 },
    { ms: 300 },
    { gear: [1, 0], vfx: [["dots", CARDE, 2, 12, 3, 12]], ms: 90 },
    { gear: [0, 0], vfx: [["dots", CARDW, 1, 11, 4, 11, 7, 11]], ms: 90 },
    { head: [1, 0], ms: 400 },
  ]);

  RUN[NAME] = { back: { rows: [23, 35], cols: [10, 14] }, front: { rows: [23, 35], cols: [15, 20] }, hem: [23, 26], top: 21, dust: [9, 18] };

  // Done: he lays his hand down. Turned to you, he spreads it: a royal flush in hearts. He tips the
  // visor up to you with the other glove; a star off the ace.
  const flush = (x, y) => pix(x, y, ["WWqWWqWWqWWqWW", "WpqWpqWpqWpqWp", "WWqWWqWWqWWqWW"], { W: CARDW, p: PIP, q: INK });
  DONE[NAME] = keys(false, [
    { view: FRONT, lh: [8, 17], vfx: fanAt(8, 17), ms: 200 },
    { view: FRONT, lh: [8, 18], vfx: flush(1, 13), in: 1, ms: 260 },
    { view: FRONT, lh: [8, 18], rh: [17, 4], ...VISOR(-1), vfx: flush(1, 13), in: 1, ms: 300 },
    { view: FRONT, lh: [8, 18], rh: [17, 4], ...VISOR(-1), vfx: flush(1, 13), fx: [["star", 13, 11, WHITE]], ms: 260 },
    { view: FRONT, lh: [8, 18], ...VISOR(-1), blink: 1, vfx: flush(1, 13), ms: 160 },
    { view: FRONT, lh: [8, 18], ...VISOR(-1), vfx: [...flush(1, 13), coins(20, 30, 22, 31, 21, 33)], ms: 600 },
  ]).frames;

  // Sleep: the visor down over his eyes, arms folded, the fan tucked under one arm.
  const FOLD = { lh: [17, 17], rh: [12, 17] };
  SLEEP[NAME] = [
    F({ view: BARE, ...FOLD, shut: 1, ...VISOR(1), head: [0, 1], vfx: card(18, 15, 2), ms: 1000 }),
    F({ view: BARE, ...FOLD, shut: 1, ...VISOR(1), head: [0, 1], band: 1, vfx: card(18, 15, 2), fx: [["zs", 21, -3, JADE]], ms: 1300 }),
    F({ view: BARE, ...FOLD, shut: 1, ...VISOR(1), head: [0, 1], band: 1, vfx: card(18, 15, 2), fx: [["zs", 21, -3, JADE], ["z", 24, -8, GOLD]], ms: 1300 }),
  ];

  // Approval: pick a card. Turned to you, he holds the fan out; one card rises out of it and waits.
  APPROVAL[NAME] = keys(true, [
    { view: FRONT, lh: [6, 15], vfx: [...fanAt(6, 15), bang(14, -8, GOLD)], ms: 420 },
    { view: FRONT, lh: [6, 15], vfx: [...fanAt(6, 15), ...card(5, 8), bang(14, -8, FLASH)], ms: 200 },
    { view: FRONT, lh: [6, 15], vfx: [...fanAt(6, 15), ...card(5, 7), bang(14, -8, GOLD)], fx: [["star", 8, 6, WHITE]], ms: 360 },
    { view: FRONT, lh: [6, 15], blink: 1, vfx: [...fanAt(6, 15), bang(14, -8, GOLD)], ms: 140 },
  ]).frames;

  // Search: the deck in one glove, he flips the cards over one by one with the other, looking for the
  // ace; the ace of spades turns up, and a glint.
  SEARCH[NAME] = keys(false, [
    { view: BARE, lh: [13, 18], rh: [17, 17], head: [1, 1], vfx: deck(13, 18), ms: 200 },
    { view: BARE, lh: [13, 18], rh: [18, 14], head: [1, 1], vfx: [...deck(13, 18), ...card(18, 11, 1)], ms: 120 },
    { view: BARE, lh: [13, 18], rh: [19, 15], head: [1, 1], vfx: [...deck(13, 18), ...card(18, 12)], ms: 240 },
    { view: BARE, lh: [13, 18], rh: [18, 14], head: [1, 1], vfx: [...deck(13, 18), ...card(18, 11, 1), ...card(22, 33, 0)], ms: 120 },
    { view: BARE, lh: [13, 18], rh: [19, 15], head: [1, 1], vfx: [...deck(13, 18), ...card(18, 12), ...card(22, 33, 0)], ms: 240 },
    { view: BARE, lh: [13, 18], rh: [18, 14], head: [1, 1], vfx: [...deck(13, 18), ...card(18, 11, 1), ...card(22, 33, 0), ...card(25, 33, 0)], ms: 120 },
    { view: BARE, lh: [13, 18], rh: [20, 13], head: [1, 0], vfx: [...deck(13, 18), ...card(19, 10, 0, INK), ...card(22, 33, 0), ...card(25, 33, 0)],
      fx: [["bang", 10, -8, GOLD], ["star", 22, 9, WHITE]], ms: 460 },
    { view: BARE, in: 1, ms: 260 },
  ]).frames;

  // Fail: he reaches for a card and his sleeve gives him away: the cards hidden in it spill out on the
  // floor, a dozen of them; he looks down at them, and his head drops.
  FAIL[NAME] = [
    F({ view: BARE, rh: [23, 13, 1], ms: 200 }),
    F({ view: BARE, rh: [24, 12, 1], head: [0, -1], vfx: [...card(22, 15), ...card(24, 17, 1), ...card(21, 18, 2)], fx: [["bang", 14, -8, RED]], ms: 120 }),
    F({ view: BARE, rh: [24, 12, 1], head: [1, 1], vfx: [...card(21, 22, 2), ...card(24, 24), ...card(20, 26, 1), ...card(26, 20, 2)], ms: 140 }),
    F({ view: BARE, rh: [22, 15], head: [1, 2], vfx: [...laid(20, 34, true), ...laid(24, 34), ...laid(27, 33, true), ...card(22, 29, 1), ...card(26, 27, 2)], ms: 180 }),
    F({ view: BARE, head: [1, 2], band: 1, vfx: [...laid(20, 34, true), ...laid(24, 34), ...laid(27, 33, true), ...laid(22, 33)], fx: [["dizzy", 12, -6, SMOKE]], ms: 900 }),
  ];

  // Hello: turned to you, he tips the visor up with two fingers, and a card turns up between them.
  HELLO[NAME] = keys(false, [
    { view: FRONT, ms: 140 },
    { view: FRONT, rh: [17, 4], in: 1, ms: 90 },
    { view: FRONT, rh: [17, 3], ...VISOR(-1), ms: 260 },
    { view: FRONT, rh: [21, 3], ...VISOR(-1), vfx: card(21, -1), ms: 220 },
    { view: FRONT, rh: [21, 3], ...VISOR(-1), blink: 1, vfx: card(21, -1, 1), ms: 140 },
    { view: FRONT, ...VISOR(-1), in: 1, ms: 420 },
  ]).frames;

  // A small roulette wheel seen from the side: its rim, the pockets turning, the ball.
  const wheel = (cx, cy, f) => [["ring", cx, cy, 5, 2, WOOD, false], ["ring", cx, cy, 3, 1, f % 2 ? PIP : INK, true],
    ["dots", CARDW, cx + [3, 0, -3, 0][f % 4], cy + [0, 1, 0, -1][f % 4]], ...pix(cx - 1, cy + 3, ["kkk", ".k.", "kkk"], { k: WOOD })];
  const felt = (x, w) => [...pix(x, 27, ["f".repeat(w), "F".repeat(w)], { f: FELT, F: FELT2 }), ["dots", WOOD, x + 1, 29, x + 1, 30, x + 1, 31, x + 1, 32, x + 1, 33, x + 1, 34, x + 1, 35,
    x + w - 2, 29, x + w - 2, 30, x + w - 2, 31, x + w - 2, 32, x + w - 2, 33, x + w - 2, 34, x + w - 2, 35]];
  const shot = (x, y, n) => [...pix(x, y, ["g.g", "gwg", "ggg"], { g: GLASS, w: n ? WHISKY : GLASS })];
  const watch = (x, y, k) => [...pix(x, y, [".G.", "GWG", ".G."], { G: GOLD, W: CARDW }), ["dots", INK, x + 1, y + 1 - (k % 2 ? 1 : 0)]];
  const star = (x, y) => pix(x, y, [".s.", "sSs", ".s."], { s: GOLD, S: BRASS2 });

  // His helpers, the riverboat's card room, each its own shape and its own job. One helper is Croaker,
  // a frog croupier in a green visor of his own: he spins the roulette wheel and watches the ball. Two
  // adds Slick, a ferret dealer who riffles a deck back and forth between her paws. Three adds Gus, a
  // pelican banker who keeps the chips in his bill and pays them out. The subagent clip is him flipping
  // a chip to Croaker, who hops in to his wheel; crew1-3 are the card room at work.
  const FROG = { g: "#4a8a3a", G: "#9ac870", E: FELT, W: CARDW, k: INK };
  const croaker = (x, f) => pix(x, 26, f % 4 === 1
    ? ["..EEEEE..", ".gWkgWkg.", "ggggggggg", "gGGGGGGgg", ".gggggggg", ".gg...gg.", "gg.....gg", ".........", "........."]
    : ["..EEEEE..", ".gWkgWkg.", "ggggggggg", "gGGGGGGgg", ".gggggggg", "gg.ggg.gg", "gg.....gg", "ggg...ggg", "........."].slice(0, 9), FROG);
  const FER = { b: "#c8a070", B: "#8a6040", W: "#f0e6d0", k: INK, p: "#e08a8a" };
  const slick = (x, f) => [...pix(x, 25, [".bb.....", "bkbb....", "pbbbb...", ".bWbbb..", "..bWbbbb", "..bbbbbB", ".bb.bb.B", ".b..b...", "bb.bb..."].concat(["........", "........"]), FER),
    ...(f % 2 ? [["dots", CARDW, x + 2, 28, x + 3, 27, x + 4, 26, x + 5, 27]] : [["dots", BACK, x + 1, 29, x + 2, 29, x + 5, 29, x + 6, 29]])];
  const PEL = { w: "#e6e6ec", W: "#fafafc", o: "#e88a2a", O: "#c0601a", k: INK, l: "#86868e" };
  const gus = (x, f) => [...pix(x, 20, f % 4 === 2
    ? ["...ww....", "..wkww...", "ooooww...", "OOOOww...", "OcOOwww..", "...wwwww.", "...wwwwww", "...wWwww.", "....www..", "....l.l..", "....l.l..", "...ll.ll.", "........."]
    : ["...ww....", "..wkww...", "ooooww...", "oOOOww...", "...wwww..", "...wwwww.", "...wwwwww", "...wWwww.", "....www..", "....l.l..", "....l.l..", "...ll.ll.", "........."], PEL),
    ...chips(x + 7, 3 + (f % 3)), ...(f % 4 === 2 ? [["dots", CHIPR, x + 1, 25]] : [])];
  const crew = (n, f) => [...felt(34, 10), ...wheel(38, 22, f), ...croaker(25, f), ...(n > 1 ? slick(44, f) : []), ...(n > 2 ? gus(52, f) : [])];
  const crewClip = (n) => ({ loop: true, cw: AW, frames: Array.from({ length: 8 }, (_, f) =>
    F({ view: BARE, head: f >= 6 ? [1, 0] : undefined, blink: f === 3 ? 1 : 0, vfx: crew(n, f), ms: 240 })) });

  UNIQUE[NAME] = {
    // Thinking: he taps a card against his beak, edge on, and his eyes go up to the visor.
    think: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, rh: [21, 11], head: [0, k === 3 ? 0 : -1], blink: k === 3 ? 1 : 0,
      vfx: card(22, 8 + (k % 2), 1), ms: k === 3 ? 160 : 280 })) },
    // Reading: he peeks at his own hand, the fan held close to his chest, one corner bent up at a time.
    read: keys(true, [0, 1, 2, 3].map((n) => ({ view: BARE, lh: [12, 16], head: [0, 1], blink: n === 3 ? 1 : 0,
      vfx: [...fanAt(12, 16), ["dots", CARDE, 9 + n * 2, 11]], ms: n === 3 ? 200 : 460 }))),
    // Asking: both gloves palm up, a shrug, the visor tipped; the "?" is jade.
    question: keys(true, [
      { view: BARE, ms: 160 },
      { view: BARE, lh: [6, 16, 1], rh: [23, 16, 1], in: 1, ...VISOR(-1), fx: [["ask", 16, -8, JADE2]], ms: 160 },
      { view: BARE, lh: [6, 15, 1], rh: [23, 15, 1], head: [1, 1], band: -1, ...VISOR(-1), fx: [["ask", 16, -8, JADE]], ms: 500 },
      { view: BARE, lh: [6, 15, 1], rh: [23, 15, 1], head: [1, 1], blink: 1, ...VISOR(-1), fx: [["ask", 16, -8, JADE2]], ms: 140 },
      { view: BARE, in: 1, ms: 260 },
    ]),
    // Listening (your voice): turned to you, he shuffles while he listens, the cards riffling from one
    // glove to the other, and nods once.
    listen: keys(true, [0, 1, 2, 3, 4, 5].map((n) => ({ view: FRONT, lh: [8, 18], rh: [18, 18], head: [0, n === 3 ? 1 : 0],
      vfx: [...deck(8, 18), ...deck(18, 18), ["dots", CARDW, ...(n % 2 ? [10, 15, 12, 14, 14, 14, 16, 15] : [10, 16, 12, 15, 14, 15, 16, 16])]],
      blink: n === 5 ? 1 : 0, ms: n === 3 ? 360 : 240 }))),
    // Speaking: turned to you, smooth; on each word a card flicks out of his glove and back.
    speak: keys(true, [
      { view: FRONT, rh: [22, 14], vfx: card(23, 10, 1), fx: [["talk", 16, -7, JADE]], ms: 200 },
      { view: FRONT, rh: [22, 14], vfx: card(23, 9), fx: [["talk", 16, -7, GOLD]], ms: 200 },
      { view: FRONT, rh: [22, 14], vfx: card(23, 10, 1), fx: [["talk", 16, -7, JADE]], ms: 200 },
      { view: FRONT, rh: [22, 14], vfx: card(23, 9, 2), ms: 240 },
      { view: FRONT, blink: 1, ms: 120 }, { view: FRONT, ms: 300 },
    ]),
    // Dancing: a soft-shoe; in time with a heel-tap the cards spring from one glove to the other in an
    // arc over his chest and back.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, lh: [7, 17], rh: [21, 17], legs: k % 2 ? [] : [TAP], head: [k % 2 ? 1 : 0, 0],
      vfx: [...card(k % 2 ? 17 - k * 2 : 9 + k * 3, k % 2 ? 10 : 12, k === 2 ? 2 : k % 2), ...card(k % 2 ? 11 : 15, 11, 1), ...deck(7, 17), ...deck(21, 17)],
      fx: k === 0 ? [["spark", 18, 34, FLASH]] : [], ms: 170 })) },
    // Swallowing (a dropped file): a shot of river whiskey, the head back, and a blink after it.
    swallow: keys(false, [
      { view: BARE, rh: [21, 16], vfx: shot(20, 13, 1), ms: 200 },
      { view: BARE, rh: [21, 10], head: [0, -1], in: 1, vfx: shot(21, 7, 1), ms: 320 },
      { view: BARE, rh: [21, 16], in: 1, vfx: shot(20, 13, 0), ms: 120 },
      { view: BARE, band: 1, blink: 1, ms: 200 }, { view: BARE, blink: 1, ms: 160 }, { view: BARE, ms: 400 },
    ]),
    // Preening: he straightens his tie, then gives the gold watch chain a polish until it shines.
    preen: keys(false, [
      { view: BARE, ms: 120 },
      { view: BARE, rh: [14, 12], in: 1, head: [0, 1], ms: 200 },
      { view: BARE, rh: [14, 13], head: [0, 1], ms: 200 },
      ...[0, 1, 2].map((k) => ({ view: BARE, rh: [17 - k, 18 + k], head: [0, 1], ms: 160 })),
      { view: BARE, fx: [["star", 18, 15, WHITE]], glow: 1, ms: 300 },
      { view: BARE, in: 1, ms: 400 },
    ]),
    // Startled: cards burst out of both sleeves at once and the derringer jumps into his hand.
    startle: { loop: false, frames: [
      P(POINT, { dy: -2, vfx: [...card(3, 9, 2), ...card(26, 8), ...card(1, 14), ...card(28, 16, 1)], fx: [["bang", 12, -8, FLASH]], ms: 110 }),
      P(POINT, { dy: -1, vfx: [...card(0, 6), ...card(29, 4, 2), ...card(2, 20, 1), ...card(30, 20)], fx: [["bang", 12, -8, FLASH]], ms: 160 }),
      P(POINT, { head: [-1, 1], vfx: [...laid(3, 34, true), ...laid(26, 34), ...card(30, 28, 1)], ms: 300 }),
      { blink: 1, vfx: [...laid(3, 34, true), ...laid(26, 34)], ms: 120 }, { vfx: [...laid(3, 34, true), ...laid(26, 34)], ms: 400 },
    ] },
    // Basking: turned to the sun, the visor shading his eyes, he fans himself slowly with his cards.
    sun: { loop: true, frames: [0, 1].map((k) => F({ view: FRONT, head: [0, -1], lh: [14 + k, 9], shut: 1,
      vfx: [...SUNBALL, ...fanAt(14 + k, 9)], fx: k ? [["star", 20, 2, WHITE]] : [], ms: 700 })) },
    // Threatening: the derringer out and level at you, the visor pulled down, his eye gone red; the
    // hammer comes back.
    threat: { loop: true, frames: [
      P(POINT, VISOR(1), { recolor: { k: RED }, glow: 1, ms: 360 }),
      P(POINT, VISOR(1), { recolor: { k: RED }, vfx: [["dots", WHITE, 28, 11]], fx: [["vein", 18, -7, RED]], ms: 120 }),
      P(POINT, VISOR(1), { dx: 1, recolor: { k: RED }, fx: [["vein", 18, -7, RED]], ms: 90 }),
      P(POINT, VISOR(1), { recolor: { k: "#8a2a2a" }, ms: 320 }),
    ] },
    // Gaping (a file held over him): he looks up at the cards wheeling round over his head, the fan held
    // up to catch them.
    gape: keys(true, [0, 1, 2].map((k) => ({ view: BARE, lh: [9, 9], head: [0, -1], blink: k === 2 ? 1 : 0,
      vfx: [...fanAt(9, 9), ...card(4 + k * 3, -6), ...card(16 - k * 2, -7 + k, 2), ...card(22, -5 - k, 1)], ms: k === 2 ? 140 : 260 }))),
    fly: { loop: true, frames: GK.rise([...card(9, 30, 1), ...card(18, 31, 2)]) },
    // Editing: he marks a card, the fan open in one glove; a pin in the other scratches a nick on a corner.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => F({ view: BARE, lh: [11, 17], rh: [15 + (k % 2), 13], head: [0, 1],
      vfx: [...fanAt(11, 17), ["dots", CARDE, 15 + (k % 2), 12]], fx: k === 1 ? [["spark", 12, 12, WHITE]] : [], blink: k === 3 ? 1 : 0, ms: 240 })) },
    // Planning: a felt table beside him; he lays out the cards one by one, face up, in a row.
    plan: keys(true, [0, 1, 2, 3, 4].map((n) => ({ view: BARE, rh: [21 + n * 2, 25], head: [1, 1], blink: n === 4 ? 1 : 0,
      vfx: [...felt(20, 14), ...Array.from({ length: n }, (_, i) => laid(21 + i * 3, 25, i % 2 === 0)).flat()], ms: n === 4 ? 600 : 300 }))),
    // A helper sent: he flips a chip off his thumb to the right; Croaker the frog croupier hops in after it
    // and sets up at his wheel. crew1 picks up there.
    subagent: { loop: true, cw: AW, frames: [
      F({ view: BARE, rh: [23, 15], head: [1, 0], vfx: chip(22, 12), ms: 220 }),
      F({ view: BARE, rh: [24, 13], head: [1, -1], vfx: chip(28, 4), ms: 120 }),
      F({ view: BARE, head: [1, 0], vfx: [...chip(36, 8), ...felt(34, 10), ...croaker(50, 1)], ms: 140 }),
      F({ view: BARE, head: [1, 0], vfx: [...chip(38, 20), ...felt(34, 10), ...croaker(42, 1)], ms: 140 }),
      F({ view: BARE, head: [1, 0], vfx: [...felt(34, 10), ...chip(38, 24), ...croaker(33, 1)], ms: 140 }),
      F({ view: BARE, head: [1, 0], vfx: [...felt(34, 10), ...wheel(38, 22, 0), ...croaker(25, 0)], ms: 300 }),
      F({ view: BARE, blink: 1, vfx: [...felt(34, 10), ...wheel(38, 22, 1), ...croaker(25, 0)], ms: 400 }),
    ] },
    // The web: he deals cards off the edge of the world, one after another out to the right; one comes
    // back to him, face up.
    web: { loop: true, frames: [
      F({ view: BARE, lh: [10, 16], rh: [22, 15], head: [1, 0], vfx: [...deck(10, 16), ...card(23, 12, 2)], ms: 200 }),
      F({ view: BARE, lh: [10, 16], rh: [23, 14], head: [1, 0], vfx: [...deck(10, 16), ...card(28, 10, 1), ...card(32, 8, 2)], ms: 120 }),
      F({ view: BARE, lh: [10, 16], rh: [22, 15], head: [1, 0], vfx: [...deck(10, 16), ...card(28, 11, 1), ["dots", BACK, 33, 6]], ms: 120 }),
      F({ view: BARE, lh: [10, 16], rh: [23, 14], head: [1, 0], vfx: [...deck(10, 16), ["dots", BACK, 33, 8]], ms: 300 }),
      F({ view: BARE, lh: [10, 16], rh: [23, 14], head: [1, 0], vfx: [...deck(10, 16), ...card(31, 7)], ms: 140 }),
      F({ view: BARE, lh: [10, 16], rh: [24, 12, 1], head: [1, 0], vfx: [...deck(10, 16), ...card(24, 8)], fx: [["star", 27, 7, WHITE]], ms: 360 }),
      F({ view: BARE, blink: 1, ms: 240 }),
    ] },

    // Context nearly full: the game got heavy. Turned to you, he loosens his tie and fans himself with
    // the cards; a drop of sweat.
    heavy: keys(true, [
      { view: FRONT, rh: [14, 12], head: [0, 1], band: 1, ms: 400 },
      { view: FRONT, rh: [15, 13], head: [0, 1], band: 1, moves: [{ chars: "T", rows: [11, 12], cols: [12, 15], dx: 1 }], ms: 300 },
      { view: FRONT, lh: [16, 10], head: [0, 1], band: 1, vfx: fanAt(16, 10), fx: [["drop", 19, 3]], ms: 240 },
      { view: FRONT, lh: [17, 9], head: [0, 1], band: 1, vfx: fanAt(17, 9), fx: [["drop", 19, 4]], ms: 240 },
      { view: FRONT, head: [0, 2], band: 2, blink: 1, ms: 900 },
    ]),
    // A tool failed and the game goes on: the derringer misfires, a dry click. He looks down the barrel,
    // blows into it, and it clicks home.
    stumble: { loop: false, frames: [
      P(POINT, { ms: 160 }),
      P(POINT, { vfx: [["dots", WHITE, 28, 11]], fx: [["dot", 32, 9]], ms: 260 }),
      F({ view: BARE, rh: [20, 10], head: [1, 1], vfx: der(21, 9, 1), ms: 220 }),
      F({ view: BARE, rh: [20, 10], head: [1, 1], vfx: [...der(21, 9, 1), smoke(22, 5, 1)], ms: 200 }),
      F({ view: BARE, rh: [20, 10], head: [1, 0], vfx: [...der(21, 9, 1), ["dots", SMOKE, 23, 3, 24, 2]], ms: 200 }),
      P(POINT, { vfx: [["dots", WHITE, 28, 11]], fx: [["spark", 29, 12, WHITE]], ms: 160 }),
      { head: [1, 0], ms: 600 },
    ] },
    // Before he sleeps: a stretch, arms up, then the arms fold and the visor comes down.
    yawn: keys(false, [
      { view: BARE, ms: 200 },
      { view: BARE, lh: [3, 3], rh: [24, 3], head: [0, -1], in: 1, moves: [{ chars: "bD", rows: [8, 9], cols: [17, 22], dy: 1 }], ms: 560 },
      { view: BARE, lh: [3, 3], rh: [24, 3], head: [0, -1], blink: 1, moves: [{ chars: "bD", rows: [8, 9], cols: [17, 22], dy: 1 }], ms: 360 },
      { view: BARE, ...FOLD, in: 1, ms: 300 },
      { view: BARE, ...FOLD, ...VISOR(1), shut: 1, head: [0, 1], ms: 900 },
    ]),
    // The user stopped him: he folds. Turned to you, he lays the fan face down and shows both palms.
    stopped: keys(false, [
      { view: FRONT, lh: [10, 17], vfx: fanAt(10, 17), ms: 200 },
      { view: FRONT, lh: [12, 21], vfx: pix(9, 20, ["bbbbbbb", "bWbWbWb"], { b: BACK, W: CARDW }), in: 1, ms: 260 },
      { view: FRONT, lh: [6, 14, 1], rh: [23, 14, 1], in: 1, vfx: laid(20, 34), ms: 500 },
      { view: FRONT, lh: [6, 14, 1], rh: [23, 14, 1], blink: 1, vfx: laid(20, 34), ms: 140 },
      { view: FRONT, lh: [6, 14, 1], rh: [23, 14, 1], vfx: laid(20, 34), ms: 500 },
    ]),
    // Out of turns until the plan resets: solitaire on a felt table, a card laid down at a time, a boot
    // tapping under it.
    waiting: { loop: true, frames: [1, 2, 3, 4, 5, 6].map((n, k) => F({ view: BARE, rh: [21 + (n % 4) * 3, 24], head: [1, 2],
      legs: k % 2 ? [TAP] : [], vfx: [...felt(20, 14), ...Array.from({ length: Math.min(n, 4) }, (_, i) => laid(21 + i * 3, 24 + (i % 2), i < n - 2)).flat()],
      blink: k === 5 ? 1 : 0, ms: 380 })) },
    // The checks passed: the jackpot. Turned to you, both gloves up, and chips and cards come raining down.
    celebrate: keys(false, [
      { view: FRONT, ms: 160 },
      { view: FRONT, lh: [5, 4, 1], rh: [24, 4, 1], ...VISOR(-1), in: 1, vfx: [...chip(6, -6), ...card(22, -7)], ms: 200 },
      { view: FRONT, lh: [5, 3, 1], rh: [24, 3, 1], ...VISOR(-1), vfx: [...chip(4, -1, CHIPB), ...card(25, -2, 1), ...chip(15, -7, CHIPG), coins(10, -4, 20, -5)], fx: [["star", 14, -2, WHITE]], ms: 220 },
      { view: FRONT, lh: [5, 4, 1], rh: [24, 4, 1], ...VISOR(-1), vfx: [...chip(2, 6), ...card(27, 5, 2), ...chip(16, -2, CHIPB), coins(9, 2, 21, 1)], ms: 220 },
      { view: FRONT, lh: [5, 3, 1], rh: [24, 3, 1], ...VISOR(-1), blink: 1, vfx: [...chip(1, 16, CHIPG), ...card(27, 14), coins(4, 26, 25, 27)], ms: 220 },
      { view: FRONT, ...VISOR(-1), in: 1, vfx: [...chip(3, 32), ...laid(24, 34, true), coins(8, 35, 21, 35)], ms: 500 },
    ]),
    // The checks failed: the law walks in. A tin star glints at the edge; the cards vanish up his
    // sleeve, both gloves go up empty, and his eyes slide side to side.
    cops: { loop: true, frames: [
      F({ view: BARE, lh: [12, 17], head: [1, 0], vfx: [...fanAt(12, 17), ...star(31, 12)], ms: 300 }),
      F({ view: BARE, lh: [16, 16], head: [1, 0], vfx: star(31, 12), fx: [["bang", 12, -8, RED], ["star", 33, 11, WHITE]], ms: 140 }),
      F({ view: BARE, lh: [7, 8, 1], rh: [22, 8, 1], head: [-1, 0], vfx: star(31, 12), ms: 360 }),
      F({ view: BARE, lh: [7, 8, 1], rh: [22, 8, 1], head: [1, 0], vfx: star(31, 12), ms: 360 }),
      F({ view: BARE, lh: [7, 8, 1], rh: [22, 8, 1], head: [0, 0], blink: 1, vfx: star(31, 12), ms: 300 }),
    ] },
    // An answer about to run out of time: turned to you, his gold watch out on its chain; he taps it,
    // a boot taps with it, and the "!" burns.
    hurry: keys(true, [
      { view: FRONT, rh: [21, 13], vfx: [...watch(20, 9, 0), bang(14, -8, GOLD)], ms: 300 },
      { view: FRONT, rh: [21, 13], legs: [TAP], vfx: [...watch(20, 9, 1), bang(14, -8, FLASH)], ms: 260 },
      { view: FRONT, rh: [21, 13], lh: [18, 10], vfx: [...watch(20, 9, 1), bang(14, -8, GOLD)], fx: [["spark", 21, 8, WHITE]], ms: 160 },
      { view: FRONT, rh: [21, 13], legs: [TAP], vfx: [...watch(20, 9, 0), bang(14, -8, FLASH)], ms: 300 },
    ]),
    // His card room at work beside him: Croaker, then Slick, then Gus.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  };

  BIRDS[NAME] = GK.bird("neophron");
  HEADS[NAME] = { rows: [
    "..wwww...", ".wEEEEEE.", "wwyykyy..", ".wyyyybbD", "..yyy..D.", "...TsT...",
  ], pal: { w: "#e6e6ec", E: "#3ea67a", y: "#f0b440", k: INK, b: "#e2d0aa", D: "#3e3632", T: INK, s: "#e2e2e8" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
