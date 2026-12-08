// Era III, the Crypt: the dead who came back. Four warriors bound by one fire: ghost-fire burns in
// each one's eyes, and bone shows where the feathers and the flesh are gone. Idle only, for now.
{
  // The era's fire: pale at its heart, deep at its edge, shared by all four.
  const GF = "#6af0c8", GF2 = "#d2fff2", GFD = "#24a088", GFX = "#145a50";
  Object.assign(RAMPS, {
    graveD: ["#121a19", "#1d2a27", "#2a3b36", "#3b5047"],
    shroudM:["#4c5868", "#717e92", "#98a5b8", "#bcc7d6"],
    shroudD:["#3c4656", "#566274", "#748296", "#97a4b6"],
    grave:  ["#1c2826", "#2e413a", "#43594e", "#5e7866"],
    rot:    ["#23402c", "#35603e", "#4e8452", "#72a866"],
    pinkF:  ["#6e3440", "#a2525e", "#cc7c84", "#eca6aa"],
    regal:  ["#241228", "#3a1c42", "#55285e", "#733c7c"],
    tarnish:["#4a3a1c", "#76602c", "#a8903e", "#d2bc6a"],
    verd:   ["#262e2b", "#3b4842", "#596a61", "#808f86"],
    buffT:  ["#6a5a40", "#958260", "#bba982", "#dcceaa"],
    shroud: ["#6c788a", "#919daf", "#b4bfcd", "#d6dfe9"],
    wan:    ["#7a6a3a", "#a8954e", "#cfbe72", "#ece0a2"],
  });
  // Plain rows (one char per cell) to the run-length rows the core reads.
  const G = (lines) => lines.map((s) => (s.replace(/\.+$/, "").match(/(.)\1*/g) ?? []).map((m) => (m.length > 1 ? m.length : "") + m[0]).join(" "));

  // ── The Gravecaller Necromancer: a hood over a pink, bare face; a staff crowned with a skull. ──
  {
    const NAME = "Gravecaller Necromancer";
    WARRIORS.push({
      name: NAME, species: "Hooded vulture", waist: 21, era: 3,
      regions: {
        c: "grave", C: { ramp: "grave", tone: 0 }, d: "snowH", f: "pinkF", e: flat(GF), k: flat("#120e14"), b: "buffT", B: { ramp: "beak", tone: 1 },
        a: "grave", r: "graveD", v: flat("#0c1211"), R: "rot", q: "rot", g: "leather", D: "bone", h: "bone", s: "wood", S: "bone", E: flat(GFD), J: flat("#120e14"), t: "legsG",
      },
      marks: [],
      glints: [[24, 1]],
      rows: G([
        "........................SSS...",
        "..........ccccc........SSSSS..",
        "........ccccccccc......SESES..",
        ".......ccccccccccc.....SSSSS..",
        "......ccccccccccccc.....SJS...",
        "......cccccccCCddddc.....sq...",
        ".....ccccccCdddddffC.....sq...",
        ".....cccccCCfkekffbb.....sq...",
        ".....cccccCffffffbbbbB...s.q..",
        ".....ccccccCffffff...B...s.q..",
        "....cccccccCCfff.........s....",
        "....ccccccccccc..........s....",
        "...ccccccccccccccc.......s....",
        "...aaccccgcccccccgcccaa..s....",
        "...aacccccgcccccgcccaaaahsh...",
        "...aacccccccgDDDDgccaaaahsh...",
        "...aacrcccrcDEEDcrccrcaa.s....",
        "...aarrrcrrrrrDDrrrrcrr..s....",
        "...aarrrrrrrrrrrrrrrrr...s....",
        "...hhrrvrrrrrrrrrrvrrr...s....",
        "....hrgggggggDDggggggr...s....",
        "....rrrvrrrrRDDRrrrvrr...s....",
        "....rrvrrrrrRRRRrrrrvrr..s....",
        "...rrrvrrrrrRRRRrrrrvrr..s....",
        "...rrrvrrrrrrRRrrrrrvrr..s....",
        "...rrvrrrrrrrRRrrrrrrvrr.s....",
        "...rrvrrrrrrrRRrrrrrrvrr.s....",
        "..rrrvrrrrrrrRRrrrrrrvrr.s....",
        "..rrvrrrrrrrrRRrrrrrrrvr.s....",
        "..rrvrrrrrrrrrRrrrrrrrvrrs....",
        "..rrvrrrrrrrrrRrrrrrrrrvrs....",
        ".rrvrrrrrrrrrrrrrrrrrrvrrs....",
        ".rrvrrrrrrrrrrrrrrrrrrrvrs....",
        ".rr.rrvrrrrrrrrrrrrrrr.rrs....",
        ".r...rr.rrrr.rrrrrr.rr..rs....",
        "......ttt.....ttt.......sss...",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "cCdfekbB", rows: [0, 10], cols: [4, 23] }, eyes: { chars: "e", to: "f" }, glow: { e: GF2, E: GF }, top: [12, -7],
      gear: { chars: "sSEJhq", rows: [0, 35], cols: [22, 28] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { recolor: { E: GF2 }, ms: 200 }, { ms: 300 }],
    };
    // Calls the dead: the skull on his staff wakes, he lifts it and looks up; a wisp of ghost-fire
    // curls out of its jaw and rises into a small skull of fire over him, which breaks into embers.
    const wisp = (x, y, c = GF) => [["dots", c, x, y, x + 1, y, x, y - 1], ["dots", GF2, x, y]];
    const ember = (...xy) => ["dots", GFD, ...xy];
    // A skull of fire, five by four: the eyes and the gaps in the teeth stay dark.
    const ghost = (x, y, c) => [["dots", c, x + 1, y, x + 2, y, x + 3, y, x, y + 1, x + 2, y + 1, x + 4, y + 1, x, y + 2, x + 1, y + 2, x + 2, y + 2, x + 3, y + 2, x + 4, y + 2, x + 1, y + 3, x + 3, y + 3],
      ["dots", GFX, x + 1, y + 1, x + 3, y + 1]];
    const UP = { gear: [0, -1], recolor: { E: GF2, J: GFD } };
    IDLE[NAME] = idleOf([
      { recolor: { E: GFX }, ms: 200 },
      { recolor: { E: GFD }, ms: 160 },
      { recolor: { E: GF }, head: [1, 0], ms: 260 },
      { ...UP, head: [1, 0], glow: 1, vfx: wisp(26, 3), ms: 150 },
      { ...UP, head: [1, -1], glow: 1, vfx: [...wisp(28, 0), ember(26, 3)], ms: 150 },
      { ...UP, head: [1, -1], glow: 1, vfx: [...wisp(27, -3), ember(28, 1)], ms: 150 },
      { ...UP, head: [1, -1], glow: 1, vfx: [...wisp(25, -5), ember(27, -2, 28, 2)], ms: 150 },
      { ...UP, head: [1, -1], glow: 1, vfx: [...ghost(20, -8, GF), ember(26, -4)], ms: 220 },
      { ...UP, head: [1, -1], glow: 1, vfx: ghost(20, -8, GF2), ms: 260 },
      { ...UP, head: [1, -1], vfx: [...ghost(20, -8, GFD), ember(25, -3)], ms: 180 },
      { gear: [0, -1], recolor: { E: GF }, head: [1, -1], vfx: [ember(20, -8, 24, -6, 22, -4)], ms: 160 },
      { recolor: { E: GFD }, head: [1, 0], blink: 1, vfx: [["dots", GFX, 19, -6, 24, -4]], ms: 140 },
      { recolor: { E: GFX }, head: [1, 0], ms: 300 },
    ]);
  }

  // ── The Ashen Lich: a skull-faced king. A tarnished crown burns at its points; his heart is a jar. ──
  {
    const NAME = "Ashen Lich";
    WARRIORS.push({
      name: NAME, species: "Red-headed vulture", waist: 21, era: 3,
      regions: {
        F: flat(GFD), G: flat(GF), g: "tarnish", o: "bone", q: "flesh", e: flat(GF), k: flat("#120e14"), b: "bone", L: "regal", l: { ramp: "regal", tone: 0 },
        r: "regal", n: "tarnish", P: flat(GF), p: flat(GFD), h: "bone", t: "bone", d: "plum",
      },
      flicker: { F: GF },
      marks: [],
      glints: [[12, 3]],
      rows: G([
        "..........F...F...F...........",
        "..........g..gGg..g...........",
        ".........ggg.ggg.ggg..........",
        ".........ggnnnnnnnnng.........",
        "...L.....ggggggggggg..........",
        "...LL....ooooooooooo..........",
        "...LlL..ooooooooooooo.........",
        "...LllL.oooooookkekoo.........",
        "....LllLqqooooookkkoobbbb.....",
        "....LllLqqqooooooooobbbbbb....",
        "....LllLLqqqqoooooo....bk.....",
        ".....LllLLqqqq................",
        ".....LLdddddqqddddLL..........",
        "....ddddnddddddddnddd.........",
        "...ddddddnnnnnnnndddrr........",
        "...rrrrrrrrrrrnnrrrrrrrrr.....",
        "..rrrrrrrrrPPPPrrrrrrrrhh.....",
        "..rrrrrrrrrpPPprrrrrrrhhhhh...",
        "..rrrrrrrrrrpprrrrrrrr..h.h...",
        "..rrhrrrrlrrnnrrlrrrr.........",
        "...hrrrrlrrrnnrrrlrrr.........",
        "...hrrrrlrrrnnrrrlrrr.........",
        "....rrrrlrrrnnrrrlrrrr........",
        "....rrrlrrrrnnrrrrlrrr........",
        "....rrrlrrrrnnrrrrlrrr........",
        "...rrrrlrrrrnnrrrrlrrr........",
        "...rrrlrrrrrnnrrrrlrrrr.......",
        "...rrrlrrrrrnnrrrrrlrrr.......",
        "...rrrlrrrrrnnrrrrrlrrr.......",
        "..rrrlrrrrrrnnrrrrrlrrr.......",
        "..rrrlrrrrrrnnrrrrrrlrr.......",
        "..rrlrrrrrrrnnrrrrrrlrrr......",
        "..nnnnnnnnnnnnnnnnnnnnnn......",
        "..rrrrrrrrrrrrrrrrrrrrrr......",
        "...rr.rrrr.rrrrrrr.rrrr.......",
        ".......ttt.....ttt............",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "FGgoqekb", rows: [0, 11], cols: [7, 26] }, eyes: { chars: "e", to: "k" }, glow: { e: GF2, P: GF2, F: GF }, top: [12, -7],
      gear: { chars: "h", rows: [15, 19], cols: [21, 27] },
      work: [{ ms: 300 }, { gear: [0, -1], recolor: { P: GF2 }, ms: 200 }, { ms: 300 }],
    };
    // Counts his heart: the jar on his chest beats twice, the fire climbs his throat into the crown,
    // its three points flare in turn, and a ring of the same fire leaves his raised hand.
    const beat = (c) => ({ P: c, G: c, p: c === GF2 ? GF : GFD });
    const flame = (x, h, c = GF2) => ["dots", c, ...Array.from({ length: h }, (_, i) => [x, -1 - i]).flat()];
    IDLE[NAME] = idleOf([
      { recolor: beat(GF2), glow: 1, ms: 120 },
      { recolor: beat(GFD), ms: 240 },
      { recolor: beat(GF2), glow: 1, ms: 120 },
      { recolor: beat(GFD), head: [0, 1], ms: 280 },
      { recolor: beat(GF), head: [0, 1], vfx: [["dots", GF, 13, 12, 14, 11]], ms: 120 },
      { recolor: beat(GF), head: [0, 1], vfx: [["dots", GF2, 14, 9, 14, 10], ["dots", GFD, 13, 12]], ms: 120 },
      { recolor: { F: GF2 }, vfx: [flame(10, 2)], glow: 1, ms: 150 },
      { recolor: { F: GF2 }, vfx: [flame(10, 1, GF), flame(14, 3)], glow: 1, ms: 150 },
      { recolor: { F: GF2 }, vfx: [flame(14, 1, GF), flame(18, 2)], glow: 1, ms: 160 },
      { gear: [0, -1], recolor: { F: GF, h: "#e8fff6" }, vfx: [["ring", 25, 15, 2, 2, GF2, false]], glow: 1, ms: 140 },
      { gear: [0, -1], recolor: { F: GF }, vfx: [["ring", 25, 15, 4, 3, GF, true]], ms: 160 },
      { gear: [0, -1], vfx: [["ring", 25, 15, 6, 5, GFD, true]], ms: 170 },
      { vfx: [["ring", 25, 15, 8, 6, GFX, true]], ms: 170 },
      { blink: 1, ms: 120 },
      { ms: 280 },
    ]);
  }

  // ── The Barrow Revenant: a knight who did not stay buried. The visor burns, the breastplate is
  //    broken over bare ribs, one arm is only bone. ──
  {
    const NAME = "Barrow Revenant";
    WARRIORS.push({
      name: NAME, species: "Cape vulture", waist: 21, era: 3,
      regions: {
        p: "buffT", i: "verd", I: { ramp: "verd", tone: 0 }, e: flat(GF), a: "verd", c: "verd", A: "rust", o: "bone", k: flat("#120e14"),
        t: "buffT", T: { ramp: "buffT", tone: 0 }, g: "rust", s: "steel", S: { ramp: "steel", tone: 1 }, h: "bone", H: "verd", l: "ironD", L: "rustD", f: "verd", K: flat("#0f302a"), O: flat(GFD),
      },
      marks: [],
      glints: [[11, 2], [23, 18]],
      rows: G([
        "..............................",
        "...........iiiii..............",
        ".........iiiiiiiii............",
        "........iiiiiiiiiii...........",
        ".......iiiiiiiiiiiii..........",
        ".......IIIIIIIIIIIII..........",
        ".......iiiiiiooookekoo........",
        ".......iiiiiiooooookkooooo....",
        ".......iiiiiiioooooooooooo....",
        "........iiiiiiooo....ook......",
        "......pp.ppppppppp............",
        ".....pppppppppppppp...........",
        "...aaaaappppppppppoo..........",
        "...aaaaaaccccccccccoo.........",
        "...aaaaaacKKKKKcccc.oo........",
        "...aaaaaacKoooKcccc.oo........",
        "...aaa.accKKKKKccc...oo.......",
        "...HHa.accKoooKccc....oo......",
        "...HH..acccKKKcccc....hh......",
        "...H...ccccccccccccc.ggggg....",
        "......AAAAAAAAAAAAA....sS.....",
        "......ttttttttttttt....sS.....",
        "......tttttttttttttt...sS.....",
        "......ttTttttttttTtt...sS.....",
        "......ttTtttttttttTt...sS.....",
        ".....tttTtttttttttTt...sS.....",
        ".....tttTtt.tttttttTt..sS.....",
        ".....tt.Tt...ttt.t.Tt..sS.....",
        "......t..t.....t...t...sS.....",
        "........llll..llll.....sS.....",
        "........llll..llll.....sS.....",
        "........lLll..lLll.....sS.....",
        "........llll..llll......S.....",
        "........llll..llll............",
        ".......fffff.fffff............",
        ".......fffff.fffff............",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "iIoek", rows: [0, 9], cols: [7, 25] }, eyes: { chars: "e", to: "I" }, glow: { e: GF2, K: GFD }, top: [12, -7],
      gear: { chars: "sSgh", rows: [13, 33], cols: [21, 27] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { gear: [0, 1], fx: [["spark", 24, 33]], ms: 140 }, { ms: 300 }],
    };
    // Comes loose: the helm sags on a broken neck, hangs, and snaps back up with a flare in the visor;
    // the ribs rattle, the bone arm swings, and ghost-fire leaks from between the ribs.
    const ARM = (dx, dy) => ({ moves: [{ chars: "H", rows: [16, 19], cols: [3, 5], dx, dy }] });
    IDLE[NAME] = idleOf([
      { head: [0, 1], ms: 240 },
      { head: [-1, 2], ms: 200 },
      { head: [-1, 3], recolor: { e: GFD }, ms: 420 },
      { head: [0, -1], recolor: { e: GF2, K: GFD }, vfx: [["dots", GF2, 19, 4, 20, 4, 21, 6, 22, 6], ["dots", GF, 20, 2, 23, 5]], glow: 1, ms: 90 },
      { head: [0, 0], recolor: { K: GFX }, dx: 1, ...ARM(-1, 0), ms: 70 },
      { dx: -1, recolor: { K: GFX }, ...ARM(1, 0), ms: 70 },
      { dx: 1, ...ARM(-1, 0), ms: 70 },
      { ...ARM(0, 0), ms: 200 },
      { ...ARM(-1, 0), recolor: { K: GFD }, vfx: [["dots", GF, 11, 13, 12, 13]], ms: 180 },
      { ...ARM(0, -1), recolor: { K: GFX }, vfx: [["dots", GF, 10, 11, 11, 11], ["dots", GFD, 12, 13]], ms: 180 },
      { ...ARM(-1, 0), vfx: [["dots", GFD, 9, 9, 10, 9], ["dots", GFX, 11, 11]], ms: 180 },
      { vfx: [["dots", GFX, 8, 7]], blink: 1, ms: 120 },
      { ms: 300 },
    ]);
  }

  // ── The Weeping Banshee: a white shroud that never touches the ground, a wild pale crest, hollow
  //    burning eyes. She does not scream for you: the ring is the sound. ──
  {
    const NAME = "Weeping Banshee";
    WARRIORS.push({
      name: NAME, species: "Egyptian vulture", waist: 20, era: 3,
      regions: {
        w: "ash", W: { ramp: "ash", tone: 0 }, y: "wan", e: flat(GF), k: flat("#120e14"), b: "wan", B: { ramp: "beak", tone: 2 },
        s: "shroud", S: { ramp: "shroud", tone: 1 }, a: "shroud", n: "shroudM", m: "shroudD", h: "bone", d: flat(GFD),
      },
      marks: [],
      glints: [[15, 4]],
      rows: G([
        ".........w..w.................",
        "........ww.wwww...............",
        "......wwwwwwwwwwwww...........",
        ".....wwwwwwwwwwwwwwyyy........",
        "....wwwwwwwwwwwwwyyyyyy.......",
        "...wwwwwwwwwwwwwykkyyyy.......",
        "..wwwwwwwwwwwwwykekyyybbb.....",
        "..wwWwwwwwwwwwwydkyyybbbbB....",
        ".wwwWwwwwwwwwwwdyyyy...B......",
        ".wwWwwwwwwwwwwwwyyy...........",
        ".wWwWwwwwwwwwwwsss............",
        ".wwwWwwwwwwwwsssss............",
        ".w.wWwwwwwwwsssssssaa.........",
        ".w..wWwwwwwssssssssaaaa.......",
        "....wWwwwsssssssssssaaaaa.....",
        "....w.Wwssssssssssssaaaaahhhh.",
        ".....w.wssssssssssssaaaa..h.h.",
        ".......wsssssssssssssaaaa.....",
        "......sssssssssssssaaaa.......",
        "......sssssssssssssaaa........",
        "......ssssssssssssssaa........",
        ".....sssssssssssssssaa........",
        ".....ssssssssssssssssa.a......",
        ".....ssssssssssssssss..a......",
        "....ssssssssssssssssss........",
        "....ssssssssssssssssss........",
        "....ssssssssssssssssss........",
        "....mmmmmmmmmmmmmmmmmm........",
        "....mmmmmmmmmmmmmmmmmmm.......",
        "....mmmm.mmmmmmmm.mmmmm.......",
        "....mmm..mmm.mmmm..mmm........",
        ".....mm...mm.mm.mm...mm.......",
        ".....m....m...m..m...m........",
        "..........m.......m...........",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "wWyekbBd", rows: [0, 9], cols: [1, 26] }, eyes: { chars: "e", to: "k" }, glow: { e: GF2 }, top: [12, -6],
      gear: { chars: "ah", rows: [12, 24], cols: [17, 26] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 200 }, { ms: 300 }],
    };
    // Grieves: the hem drifts, she lifts her face and wails without a sound (the arcs are the wail,
    // her crest streams back), the shroud thins nearly to nothing but her eyes, and she gathers again.
    const DIM = { n: "#56606e", a: "#6e7a8a", s: "#6e7a8a", S: "#4a5462", m: "#4a5464", w: "#9a9aa4", W: "#6a6a74", h: "#8a826c", y: "#8a7c50", b: "#8a7c50", B: "#3a3630" };
    const GONE = { n: "#2c333e", a: "#343c48", s: "#343c48", S: "#262c36", m: "#232a34", w: "#4e4e58", W: "#383842", h: "#4a4538", y: "#4a4430", b: "#4a4430", B: "#26231f" };
    const HEM = (dx) => ({ hem: { rows: [27, 33], dx } });
    const CREST = { moves: [{ chars: "wW", rows: [1, 14], cols: [0, 9], dx: -1 }] };
    const wail = (r, c, r2, c2) => [["arc", 24, 6, r, -55, 55, c, 1], ...(r2 ? [["arc", 24, 6, r2, -45, 45, c2, 1]] : [])];
    IDLE[NAME] = idleOf([
      { ...HEM(1), ms: 300 },
      { ...HEM(1), head: [0, -1], ms: 280 },
      { ...CREST, head: [1, -1], glow: 1, recolor: { d: GF }, vfx: wail(3, GF2), ms: 140 },
      { ...CREST, head: [1, -1], glow: 1, recolor: { d: GF2 }, vfx: wail(5, GF, 2, GF2), ms: 140 },
      { ...CREST, ...HEM(-1), head: [1, -1], glow: 1, vfx: wail(7, GFD, 4, GF), ms: 150 },
      { ...CREST, ...HEM(-1), head: [1, -1], glow: 1, vfx: wail(8, GFX, 6, GFD), ms: 160 },
      { ...HEM(-1), head: [1, -1], vfx: wail(8, "#0f2a26"), recolor: DIM, ms: 200 },
      { ...HEM(-1), recolor: GONE, ms: 420 },
      { recolor: DIM, ms: 200 },
      { ...HEM(1), blink: 1, ms: 120 },
      { ...HEM(1), ms: 260 },
    ]);
  }
}
