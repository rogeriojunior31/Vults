// Era III, the Crypt: the dead who came back. Six warriors bound by one fire: ghost-fire burns in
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
    necroR: ["#0e1612", "#1e2c26", "#2a3a32", "#3a4e44"],
    // The Revenant's drawn arm: his own bleached bone, with a dark edge so it reads over his ribs and his coffin.
    revB: ["#2a2620", "#d8d0b8", "#e8e2cc", "#f6f2e4"],
    lichR:  ["#24122c", "#361c42", "#4e2a5c", "#6a3a7c"],
    wraith: ["#4a546a", "#647088", "#8290a4", "#aeb8c8"],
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
        // the grave-green hood, lit edge to the dark of its folds; its black inside
        Y: flat("#4e6a5e"), K: flat("#36504a"), c: flat("#263a34"), x: flat("#1a2824"), X: flat("#111a18"), C: flat("#070b0a"), O: flat("#7e6630"),
        // the hooded vulture's bare face, gone the grey-pink of the dead; the white down on its crown
        F: flat("#b88484"), f: flat("#946468"), o: flat("#6a4448"), d: flat("#d6d0c4"), i: flat("#8e8a80"),
        k: flat("#0c080e"), e: flat(GF), b: flat("#b4a47e"), B: flat("#6e6450"),
        // the robe and its sleeves, lit to the deepest fold
        Z: flat("#3a4e44"), z: flat("#2a3a32"), r: flat("#1c2822"), v: flat("#0e1612"), N: flat("#0a100e"), A: flat("#34463e"), a: flat("#1e2c26"),
        // the belt, the bone charms and beads, the rotted sash, the rune stitches, the pouch, grave dirt
        g: flat("#3a2a1c"), G: flat("#5a4430"), D: flat("#cfc6ae"), n: flat("#cfc6ae"), R: flat("#22342a"), q: flat("#304a32"), u: flat(GFX), p: flat("#3a2a1c"), m: flat("#2b2a20"),
        // the staff: the skull and its fire, the wood, its leather wrap, the hand on it, his talons
        S: flat("#d8ceb4"), T: flat("#8e8470"), E: flat(GFD), J: flat("#0c080e"), s: flat("#4a3424"), w: flat("#7a5a40"), W: flat("#2a1e14"), h: flat("#cfc6ae"), t: flat("#6a6458"),
      },
      marks: [],
      glints: [[24, 1]],
      rows: G([
        "........................SSS",
        "..........YKccx........SSSTT",
        "........YYKKccccx......SESET",
        ".......YYxKKccccxx.....SSJTT",
        "......YYxKKKKcccxxx.....SJT",
        "....x.YYxKxKOCCdddix.....sq",
        "...x.YKxcxOCddiioffC.....sq",
        "...X.KcxxOCCFkekfobb.....sq",
        "..X..KcxxOCffffoobbbbB...s.q",
        "..xx.KKcxxOCfffooo...B...s.q",
        "...XKKccxXOCCfoo.........s",
        "....KKKxcccxxxX..........s",
        "...KKKcxccccxxxxXX.......s",
        "...AAKKxcgccccxxxgXXXaa..s",
        "...AAKKKcnnccxxxnnXXaaaahsh",
        "...AAKKccccngDDDDgXXaaNNhsh",
        "...AAKZccczcDEEDxrXXrXNN.s",
        "...ANZZZKzzzzzDDrrrrXrr..W",
        "...OOZZZzzzzzrrrrrrrrr...s",
        "...hhZZvzzzzrrrrrrvrrr...s",
        "....hZnngGgggDDggggggr...s",
        "....WWWWzzDrRDDRrDnvrr...s",
        "....WEDWzzDrRqqRrDnrvrr..s",
        "...ZWWWWzurrRqqRDrDrvrN..W",
        "...ZzWWzzuurrRqrrrrrvrN..W",
        "...ZzvzzzrrrrRqrruurrvNN.s",
        "...zzvzzurrrrRRrrurrrvNN.s",
        "..zzzvzzrurrrRqrrrrrrvNN.s",
        "..zzvzzrrrrrrRRrrrurrNvN.s",
        "..zzvzzrrrrrrrRrrurrrNvNNs",
        "..zzvzzrrrrrrrqrrrrrrNNvNs",
        ".zzvzrrrrrrrrrRrrrrrNNvNNs",
        ".zzvzrrrrrrrrrrrrrrNNNNvNs",
        ".zzmrrvrrrrrrrrmrrrNNm.NNs",
        ".z...N..rmr..rNrr.z..m.NNs",
        "......ttt.....ttt.......sss",
      ]),
      // "front": turned to you, the face deep in the hood, the staff in his far hand.
      views: {
        front: G([
          "........................SSS",
          "...........YKKccx......SSSST",
          ".........YYKKKcccxx....SESET",
          "........xYYKKccccxxx...SSSTT",
          ".......YxKCOCCCCOCxxx...SJT",
          ".......YxCdddddddiCxx....sq",
          "......YKxCddddiiiiCxxX...sq",
          "......KxKCFkeffekoCxxX...sq",
          "......KxKCFfobboooCxxX...sq",
          "......KxKCoffbbBooCxxX...sq",
          ".....KKxKcCofbBooCxxxXX..s",
          ".....KKxcccCokBkCxxXxXX..s",
          "....zKKKccccccxxxxxXXXXA.s",
          "...AAAKKnZZzzzrrrrrnXXaa.s",
          "...AAAZZZznznrrnrnrraaaahsh",
          "...AAAZZzzzzDDDDrrrraaNNhsh",
          "...AaaZZZzzzDEEDrrrrrrrr.s",
          "...AaNZvzzzzzDDrrrrrvrrr.W",
          "...OOAZvzzzzzrrrrrrrvrrr.s",
          "...hhZZvzzzzrrrrrrrrvrrr.s",
          "...ZhgnggGgggOOggggggggN.s",
          "...ZWWWWzzDrrRRrrDrrvrrN.s",
          "...ZWEDWzzDrrRqrrDrrvrrN.s",
          "...ZWWWWzrrrrRqrrrDuvrNN.W",
          "..zzzWWvrrrrrRRrrrrrurNN.W",
          "..zzzzvzurrrrRqrrrrrrvNN.s",
          "..zzzzvzrurrrRqrrrrrrvNN.s",
          "..zzzzvrrrrrrRRrrrrrrvNN.s",
          "..zzzzvrrrrrrRqrrrurNvNN.s",
          "..zzzzvurrrrrRqrrrrrNvNN.s",
          ".zzzzrvrrrrrrRRrrrrNNvNN.s",
          ".zzzzrvrrrrrrRqrrrrNNvNN.s",
          ".zzzrrvrrrrrrrrrrrNNNvNN.s",
          ".zzzmvrrrrrrrrrrrrNNmNvN.s",
          ".z.zr.rrr.rm.rrr.rN.NN.N.s",
          "........ttt....ttt......sss",
        ]),
      },
    });
    ANIM[NAME] = {
      head: { chars: "YKcxXCdiFfoekbBO", rows: [0, 10], cols: [4, 23] }, eyes: { chars: "e", to: "f" }, glow: { e: GF2, E: GF }, top: [12, -7],
      gear: { chars: "sSTEJhqWw", rows: [0, 35], cols: [22, 28] },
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
        // the crown, tarnished nearly black: its three flames, the gems, gold from its last glint down
        F: flat(GFD), G: flat(GF), O: flat("#c8b060"), j: flat("#a8904a"), g: flat("#7e6630"), n: flat("#54421c"), N: flat("#2e2410"),
        // the skull, bone gone grey, highlight to crevice, its cracks; the beak and its hook; the eye
        i: flat("#d4ccb4"), o: flat("#b0a688"), u: flat("#7e745c"), U: flat("#4c4436"), x: flat("#2a2420"),
        B: flat("#c4b898"), b: flat("#8e8268"), v: flat("#5a5040"), K: flat("#1a1614"), k: flat("#0c080e"), e: flat(GF),
        // what is left of the bare red neck, dried dark
        R: flat("#7a2a26"), q: flat("#5a1c1a"), Q: flat("#36100e"),
        // the standing collar, the mantle of ash, the robe gone almost black, its tears showing his ribs
        L: flat("#4a2a52"), l: flat("#1a0c1e"), E: flat("#5e5a64"), d: flat("#46424c"), D: flat("#2e2b34"),
        s: flat("#3a2244"), r: flat("#2a1632"), a: flat("#1e0e24"), A: flat("#120814"), c: flat("#b0a688"),
        // the grave chain across his breast, the jar on it (his heart), bone hands and feet, the rags
        z: flat("#3a3840"), Z: flat("#6a6872"), P: flat(GF), p: flat(GFD), h: flat("#d4ccb4"), H: flat("#8e8268"), t: flat("#b0a688"), T: flat("#5a5040"), m: flat("#2e2b34"), M: flat("#1c1a22"),
      },
      flicker: { F: GF },
      marks: [],
      glints: [],
      rows: G([
        "...........F...F...F",
        "..........jGn.jGn.jNn",
        "..........jgnjjgnjjgn",
        "..........jjggnggggngn",
        "..L.......NOnnnOnnnOnN",
        "..LL.....iiiooooooooouu",
        "..LlL...iiioooooooiiiuu",
        "..LllL..iioxoouxoUkkkkUu",
        "...LllL.iooxouUuoUkkekkUBBBb",
        "...LllL.iouoxoUUouUkkkUuBbbbbK",
        "...LllLLRqqouUuuxuxUk..vvvvKK",
        "....LllLRqqqouuuUUx",
        "....LLlLRqqQQUUUQQ",
        "....EEEEdEEdEdddEEdd",
        "...EEdEEdEdddEdddDdDD",
        "...sddDdddDnOOndDdDDDrr",
        "..sszZzZzZzPPPPZrrraaOhh",
        "..ssrsrrrrrpPPprZzaaaOhhhh",
        "..sssrrrrrrnppnrrrzZAa.hHhh",
        "..OOsrsArrrjnrrrArraaA.h.h",
        "..hhsrsArrrjnrrrArraaA",
        "..HhsrsArrrjnrrrArraaA",
        "...hjAAAAgnOjngggggnnn",
        "...ssAcccArjnrrrrArraaA",
        "..ssrAAAAArjnrrrrArraaA",
        "..ssrsAccArjnrrrrArraaA",
        "..ssrsAAAArjnrrrrArraaA",
        "..sssArAcArjnrrrrrArraaA",
        "..sssArAArrjnrrrrrArraaA",
        ".ssrsArrrrrjnrrrrrArraaA",
        ".ssrsArrrrrjnrrrrrArraaA",
        ".sssArrrrrrjnrrrrrrArraaA",
        "..jjggg.gggggg.ggggg.ggnnn",
        "..ar.Aa.raA.ar.Aa.aA.aA.a",
        "..a...A..a...A..a...A...A",
        ".......tT......tT",
      ]),
      // "front": turned to you, the jar at his breast, both bone hands at his sides.
      // "front": turned to you, the jar at his breast, both bone hands at his sides.
      views: {
        front: G([
          "..........F....F....F",
          ".........jGn..jGn..jNn",
          ".........jjgnjjgnjjgn",
          ".........jjggnggggggnn",
          ".....L...NOnnnnOnnnnON...L",
          "....LL...iiiooooooouuu...LL",
          "....LlL..iioooooxouuu...LlL",
          "....LllL.iUkkkUoUkkkUu.LllL",
          "....LllL.iUkekUBUkekUu.LllL",
          "....LllL.ioUkUoBbvUkUu.LllL",
          "....LllL..UuxuBbvuxuU..LllL",
          ".....LllL..UoUkvKkUoU.LllL",
          ".....LLlL..QxQK.QxQ..LlLL",
          ".....EEEdEEdEdEEdEdEEdd",
          "....EEdEEdEdddEdEddDdDDD",
          "....ssZzAsrrrnOOnrrrAzZaA",
          "....ssrrzZzZzPPPPZzZzaaaA",
          "....ssrrAsrrrpPPprrrAaaaA",
          "....ssrrAsrrrnppnrrrAaaaA",
          "...OOsrrAsrrrrjnrrrrAaaaOO",
          "...hhsrrAsrrrrjnrrrrAaaahh",
          "...HhsrAsrrrrrjnrrrrrAaahH",
          "...hhggggggggnOjnggggggnhn",
          "...hsrrAsrrrrrjnrrAAAAaaah",
          "...ssrrAsrrrrrjnrAcccAaaaA",
          "...ssrAsrrrrrrjnrAAAAAAaaA",
          "...ssrAsrrrrrrjnrAccAaAaaA",
          "..ssrrAsrrrrrrjnrAAAAaAaaaA",
          "..ssrrAsrrrrrrjnrAcAraAaaaA",
          "..ssrAsrrrrrrrjnrrAAraaAaaA",
          "..ssrAsrrrrrrrjnrrrrraaAaaA",
          "..ssrAsrrrrrrrjnrrrrraaAaaA",
          "...jjggg.gggggggg.ggggg.gnnn",
          "...ar.Aa.raA.ar.Aa.aA.aA.aA",
          "...a...A..a...A..a...A...A",
          "..........tT......tT",
        ]),
      },
    });
    ANIM[NAME] = {
      head: { chars: "FGjgnNOiouUxBbvKkeRqQ", rows: [0, 12], cols: [7, 28] }, eyes: { chars: "e", to: "k" }, glow: { e: GF2, P: GF2, F: GF }, top: [12, -7],
      gear: { chars: "hO", rows: [15, 19], cols: [21, 27] },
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
      { recolor: beat(GF), head: [0, 1], vfx: [["dots", GF, 13, 14, 13, 13]], ms: 120 },
      { recolor: beat(GF), head: [0, 1], vfx: [["dots", GF2, 13, 11, 12, 12], ["dots", GFD, 13, 13]], ms: 120 },
      { recolor: { F: GF2 }, vfx: [flame(11, 2)], glow: 1, ms: 150 },
      { recolor: { F: GF2 }, vfx: [flame(11, 1, GF), flame(15, 3)], glow: 1, ms: 150 },
      { recolor: { F: GF2 }, vfx: [flame(15, 1, GF), flame(19, 2)], glow: 1, ms: 160 },
      { gear: [0, -1], recolor: { F: GF, h: "#e8fff6" }, vfx: [["ring", 25, 15, 2, 2, GF2, false]], glow: 1, ms: 140 },
      { gear: [0, -1], recolor: { F: GF }, vfx: [["ring", 25, 15, 4, 3, GF, true]], ms: 160 },
      { gear: [0, -1], vfx: [["ring", 25, 15, 6, 5, GFD, true]], ms: 170 },
      { vfx: [["ring", 25, 15, 8, 6, GFX, true]], ms: 170 },
      { blink: 1, ms: 120 },
      { ms: 280 },
    ]);
  }

  // ── The Barrow Revenant: a cape vulture's bones that would not stay buried. A rusted kettle helm on
  //    the skull, a short deep beak with its horn hooked over the tip, three thick ribs with the
  //    fire low between them; he hauls his own coffin on his back, its foot dragging in the earth, by
  //    a grave chain over his shoulder that his bone hand grips at his breast. Hand-shaded, light
  //    from the upper left, so every region is a flat colour. ──
  {
    const NAME = "Barrow Revenant";
    WARRIORS.push({
      name: NAME, species: "Cape vulture", waist: 25, era: 3,
      regions: {
        // the kettle helm, rusted brown iron, split down the crown, and its rust
        Y: flat("#7a6650"), U: flat("#5e4a36"), N: flat("#46341f"), X: flat("#2e2012"), r: flat("#8a4a2a"),
        // the vulture skull: edge light to crevice, the sockets, the eye's coal, the horn hooked over the beak
        h: flat("#e8e2cc"), o: flat("#d8d0b8"), O: flat("#b4aa8c"), p: flat("#8e8268"), P: flat("#5e5444"), Q: flat("#34302a"), k: flat("#0c0a10"), e: flat(GF), a: flat("#6e5c48"), b: flat("#3e3228"), B: flat("#1e1814"),
        // the ribs, the fire in them (low to bright), the arm that grips the chain, the arm that hangs (turned to you)
        z: flat("#d8d0b8"), E: flat("#b4aa8c"), m: flat("#8e8268"), n: flat("#5e5444"), G: flat(GFX), g: flat(GFD), f: flat(GF), F: flat(undefined), A: flat("#d8d0b8"), Z: flat("#b4aa8c"), T: flat("#8e8268"), M: flat("#5e5444"), l: flat("#d8d0b8"), t: flat("#b4aa8c"), x: flat("#8e8268"), j: flat("#5e5444"),
        // the coffin on his back: its lit lip, its carved wood, its iron bands (the chain's links too), its cross of fire
        L: flat("#7a6448"), w: flat("#5a4632"), W: flat("#46362a"), v: flat("#33281e"), V: flat("#241c14"), y: flat("#140f0a"), i: flat("#8c8a84"), I: flat("#64625c"), J: flat("#3e3c38"), c: flat(GF), C: flat(GF2), q: flat(GFD),
        // the shroud, the greave on his back leg and its rust, the dirt his coffin drags
        s: flat("#6c665a"), S: flat("#4e493f"), u: flat("#33302a"), "@": flat("#8c8a84"), "%": flat("#64625c"), "&": flat("#3e3c38"), R: flat("#5a2e1a"), d: flat("#3e3426"), D: flat("#2a2218"),
      },
      marks: [],
      glints: [],
      rows: G([
        "",
        "",
        "",
        "",
        "",
        "",
        "...............YkUN",
        ".............YYrUkNN",
        "............YUUUUNUUX",
        "......vWvVV..PPPPPPPp",
        "......vyvwLyhoOOOOkkkOO",
        ".....iyWvVLVooOOOOkekOkk",
        ".....iIIIiLVoOOOOpkkkpOOab",
        "....vyWvIIJV.pOOOOOpOOOOabB",
        "....vyWvVLiV.oPpP....PPpbB",
        "...vyWvssss.oO...pOOOOP..bB",
        "...vyWsSSSuJPQ...PP.......B",
        "...vyWsSSuVziAZ",
        "...vqcSuVzEzzJAZm",
        "..vyWCcqLnmkkGiTM",
        "..vyWcwVLzEzzEEJAZ",
        "..vyWcVVLnmkGgfgiAAZT",
        "..vycwVLVzEzzEEEEMTM",
        ".vyWcwVLVnmkkGGGk",
        ".vyWcVLVVzEnmEEm",
        ".vyvwVLVhoOOOp",
        ".vyvwVLVPsSsSoO",
        "vyWvVLVV.spPu.pP",
        "vyvvVLV..SPQu.oO",
        "iIIVLLV..@%&..oO",
        "iIIIiVV..r%&.oO",
        "vyvViV...R%&.pP",
        "yvVLVV...@%&.oO",
        "WvVLV....pP..oO",
        "VdwLV...pPPQhoOOp",
        "dDdVD..Q.p.Q.O.O.p",
      ]),
      // "front": turned to you, the skull bowed, the coffin's head over his shoulder and its foot at his side.
      views: {
        front: G([
          "",
          "...............YYkUN",
          "......LLLLLLvYYrUkNNX",
          ".....LwWcWWYUUUUNUUUUNX",
          ".....LqcCcqWPPPPPPPPPPP",
          "....LwWWcWWhoPOkkOOkkPOP",
          "....LwWWcWWooOOkeOOekOOP",
          "...LwWWWcWWoOOOOkooOkOOpP",
          "...LwWWWcWWWpOOPhoOPOOpP",
          "...LwWWWWWWWWPPpPoOPpPP",
          "...iIIIIIIIIIIJQpoOpQ",
          "...LwyWWWsssyvV.poOp..SSu",
          "...LwyWWsssSyvV.PabP...SSuu",
          "...LwyW@%i&WzzEEmbBmEEzzSSu",
          "....Lwy%rRJWzzEEEznEEEm..Su",
          "....LwyWWltiJkGGgzgGGkk.AZ",
          "....LwyWWltzziJEEznEEEEmAZ",
          "....LwyWWxjWkGgiJEfgGAAZTM",
          "....LwyWltWzzEEEEiJiJAZTM",
          "....LwyWltWWykkGGnGGkTM",
          "....LwylltxWynmEEzzEEm",
          "....LwyjWjWjvzzEEzzEEm",
          "....LwyWWWWyvsSsuSsuS.oO",
          "....LwyWWWWy@%&S..u.S.oO",
          "....LwyWWWWy@%&.......oO",
          "....LwyWWWWyr%&.......oO",
          "....LwyWWWWyR%&.......pP",
          "....LwyWWWWy@%&.......oO",
          ".....LwyWWWy@%&.......oO",
          ".....iIIIII%@%&.......oO",
          ".....LwWWWWW@%&.......oO",
          ".....LwWWWWW@%&.......oO",
          ".....LwWWWWpPV........oO",
          ".....LwWWWhoOP........hoOP",
          ".....vVVVPVOVp.......P.O.O.p",
          "..dDdDdDdDdDdD",
        ]),
      },
    });
    ANIM[NAME] = {
      head: { chars: "YUNXrhoOpPQkeabB", rows: [0, 16], cols: [8, 28] }, eyes: { chars: "e", to: "O" }, glow: { e: GF2, f: GF2, F: "#ffffff", c: GF2 }, top: [17, -1],
      gear: { chars: "LwWvVyiIJcCq", rows: [0, 35], cols: [0, 29] },
      // Working: he hitches the coffin up his back and lets it settle, the fire in the cross flaring.
      work: [{ ms: 300 }, { gear: [0, -1], ms: 160 }, { gear: [0, 1], recolor: { c: GF2 }, vfx: [["dots", "#3e3426", 0, 35, 4, 35]], ms: 160 }, { ms: 300 }],
    };
    // His habit at rest: he hitches the coffin up, the jaw clacks once, the fire between his ribs
    // breathes up and down, and the coffin's foot scrapes the dirt as it settles.
    const JAW = { chars: "pOP", rows: [15, 16], cols: [17, 22], dy: 1 };
    IDLE[NAME] = idleOf([
      { gear: [0, -1], ms: 220 },
      { gear: [0, -1], head: [0, 1], ms: 200 },
      { head: [0, 1], recolor: { f: GF2, g: GF }, glow: 1, ms: 300 },
      { recolor: { f: GF, g: GFD }, ms: 260 },
      { moves: [JAW], ms: 140 }, { ms: 120 }, { moves: [JAW], ms: 140 },
      { vfx: [["dots", "#3e3426", 1, 34, 4, 35, 6, 35]], ms: 200 },
      { blink: 1, ms: 120 },
      { ms: 300 },
    ]);
  }

  // ── The Weeping Banshee: an Egyptian vulture's wan face under a wild white crest grown long as a
  //    mourner's hair, falling down her back past the waist; a silver circlet with a drop of ghost-fire
  //    in it, and a tear of the same fire that never dries. A burial shroud bound with a cord, a sleeve
  //    she keeps her long bone fingers in, and a hem that comes apart into tatters: she never touches
  //    the ground. Hand-shaded, light from the upper left, so every region is a flat colour. ──
  {
    const NAME = "Weeping Banshee";
    WARRIORS.push({
      name: NAME, species: "Egyptian vulture", waist: 20, era: 3,
      regions: {
        // the hair, lit edge to shade
        t: flat("#fbf9f5"), w: flat("#e2e0e6"), W: flat("#b8b6c2"), g: flat("#8a8896"), G: flat("#5c5a68"),
        // the shroud, lit to the deepest fold
        s: flat("#aeb8c8"), S: flat("#8290a4"), a: flat("#647088"), A: flat("#4a546a"), n: flat("#323a4c"),
        // her wan face, the slender beak and its dark hook, the eye in its socket
        Y: flat("#f2dc86"), y: flat("#d6b658"), u: flat("#a08038"), B: flat("#f0e8d4"), b: flat("#c2b698"), v: flat("#8a7e64"), K: flat("#3a3230"),
        k: flat("#120e14"), e: flat(GF),
        // the tear that never dries, the silver circlet and the drop of fire in it
        d: flat(GFD), D: flat(GFX), c: flat("#cfd6e4"), C: flat("#6c7488"), f: flat(GF),
        // bone fingers, the burial cord, the hem's tatters
        h: flat("#ece2c8"), H: flat("#b0a07e"), o: flat("#cdbf98"), O: flat("#8e7e58"), m: flat("#4a5466"), M: flat("#2e3542"),
      },
      marks: [],
      glints: [[16, 3]],
      rows: G([
        "............t..t.t",
        "..........ttttwwWW",
        "........ttttwwwwWCYY",
        ".......ttttwwWwCccfYy",
        "......ttttwwCccW.YYYyy",
        ".....twwtwCcgWggYYkkYyyBBB",
        "....twwtwWWgWgggYkekyyyBBBBbb",
        "...twwwtwWggWgggYykkyuyBbbbbbK",
        "...twwtwwgWgWggg.ydyyuuvvvvKK",
        "...twtwwWgWgggG..uduyu",
        "...twwwwgWgWWgGGSsDSsa",
        "...twtwwgWgWgGGsSssSSaa",
        "..twwtwWgwgggGsSsssSSAna",
        "..twwtwgWwggGsSssSsSaAnA",
        "..twtwwgwgWgGsSssSSsaSAnaA",
        ".twwtwWgwggGsSsSSsSsSaAnaaA",
        ".twwtwWgwggGsSsSSaSasaSAnaA",
        ".twwtWgWwGGsSSSSaASasSaAnAA",
        "twwtwWgwWGGsSSSSaASAsSaAnAA",
        "twwtwWgwggGsSSSSaASAssSaAnA",
        "twwtWWgwGGoOooOooOooOsSaAnA",
        "twwtWgWwGGsSOSSSSaSaAAhhhH",
        "twtwWgwWGGsSoSSnSaSaaA.hHhh",
        "wWwWgGWGGsSOSnSSaSnaaAA.h.h",
        "wWwWgGgGGsSSnSSaSnaaSaA",
        ".wWWGgGGsSSnSSaaSnSaSaA",
        ".wWWGgGssSnSSSanSSaSaaA",
        "..WW.WWsSSnSSaanSSaSaaAA",
        "..W..WsSSnSSaanSSSaSaaAA",
        "...W..sSSnSSSaanSSaSaaAA",
        ".....sSSnSSSaanSSaaSaaAA",
        ".....mMmMmMmMmMmMmMmMmMm",
        ".....m.M.m..M.m..M.m.M.m",
        ".......M...M....M...M",
        "..........M.......M",
        "",
      ]),
      // "front": turned to you, hands clasped at her breast, both eyes and both tears.
      views: {
        front: G([
        "...........tttwWwwWw",
        ".........tttttwWwwwwW",
        ".........ttttwwWwwwwWg",
        "........ttCcCcCfCcCcCWg",
        ".......wWgtwYYYDyywwgg",
        "......wwWgwwYYYYyywwggg",
        "......wwWgwYkkYBykkWggGg",
        ".....twwWggYkeBBbekWggGgG",
        ".....wwWgggyYkBBbkuWWggGg",
        ".....wwWggg.dyBbvydWWggGg",
        ".....wwWgg.sdybbvaDaWWgGg",
        ".....wWgggsSDaavaaAAWWggG",
        ".....wWgggSsssKKsSSSWWggG",
        ".....wWgggSSsssssSSSWWggG",
        ".....wWgggSSssssSSSSWWWgG",
        "....wWWggasSSsssSSSaSWWggG",
        "....wWWggsaShhHhhHSaAWWggG",
        "....wWWggsasHhhHhhaSAWWggG",
        "...ttWwWgssaShHhHSaASgWggGG",
        "...ttWwWgsssssSSSSSSagWggGG",
        "...ttWwWgsssssSSSSSSagWggGG",
        "...twWwgWOooOooOooOooggWGGG",
        "...twtWgWSnssSSOSSSSnggWGGG",
        "...twtWgWSnsSnSoSnaSnggWGGG",
        "...twtWgsSnsSnOSonaaSngWGGG",
        "....ttWwSnsSSnSSSnaaSnggGG",
        ".....tWwSnsSSnSSSnaaSnggGG",
        ".....wsWSnSSSnSSSnaaSnAg",
        ".....wssSnSSSnSSSnaaaanA",
        ".....wsSnsSSSnSSSnaaAanA",
        "......aSnaaaSnaaSnaaAanA",
        ".....mMmMmMmMmMmMmMmMmMmM",
        ".....m.m.M.m.m..m.M.m.m.m",
        ".....M.m...m.M..m...m.M.M",
        ".......M...M....M...M",
        "",
        ]),
      },
    });
    ANIM[NAME] = {
      head: { chars: "twWgGYyuBbvKkefdDcC", rows: [0, 9], cols: [9, 29] }, eyes: { chars: "e", to: "k" }, glow: { e: GF2, f: GF2 }, top: [12, -6],
      gear: { chars: "hH", rows: [20, 24], cols: [21, 28] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 200 }, { gear: [0, -1], recolor: { f: GF2 }, ms: 160 }, { ms: 300 }],
    };
    // Grieves while she waits: she hovers, a whole pixel at a time, her hair drifting behind her a beat
    // late; a tear of ghost-fire wells, runs and falls; now and then she lifts her face and keens.
    const HEMI = (dx) => ({ hem: { rows: [27, 34], dx } });
    const DRIFT = (dx) => ({ moves: [{ chars: "twWgG", rows: [10, 30], cols: [0, 9], dx }] });
    const tearAt = (y, c = GF2) => [["dots", c, 18, y], ["dots", GFD, 18, y - 1]];
    const keen = (r, c) => [["arc", 28, 7, r, -50, 50, c, 1]];
    IDLE[NAME] = idleOf([
      { ...HEMI(1), ms: 320 },
      { ...HEMI(1), ...DRIFT(-1), dy: -1, ms: 320 },
      { ...HEMI(-1), ...DRIFT(-1), dy: -1, vfx: tearAt(12), ms: 240 },
      { ...HEMI(-1), dy: 0, vfx: tearAt(16), ms: 200 },
      { ...HEMI(1), vfx: tearAt(21, GFD), ms: 200 },
      { ...HEMI(1), blink: 1, ms: 140 },
      { ...HEMI(1), ...DRIFT(-1), dy: -1, ms: 320 },
      { ...HEMI(-1), ...DRIFT(-1), dy: -1, head: [0, -1], glow: 1, recolor: { f: GF2 }, vfx: keen(2, GF2), ms: 160 },
      { ...HEMI(-1), ...DRIFT(-2), dy: -1, head: [0, -1], glow: 1, vfx: [...keen(4, GF), ...keen(2, GF2)], ms: 160 },
      { ...HEMI(-1), ...DRIFT(-1), head: [0, -1], vfx: keen(5, GFD), ms: 180 },
      { ...HEMI(1), ms: 320 },
    ]);
  }
  // ── The Ramskull Reaver: a white-backed vulture who dug himself out of the barrow and armed himself
  //    from it: a ram's skull for a helm, a ribcage for a breastplate with a ghost-fire ember for a
  //    heart, a round shield rimmed with vertebrae, a jawbone axe on a femur. Hand-shaded, light from
  //    the upper left, so every region is a flat colour; the axe and the shield have chars of their own.
  {
    const NAME = "Ramskull Reaver";
    WARRIORS.push({
      name: NAME, species: "White-backed vulture", waist: 33, era: 3,
      regions: {
        // bone: highlight to crevice
        t: flat("#fff8e8"), o: flat("#ece2c8"), O: flat("#c4b896"), R: flat("#a8966e"), r: flat("#6e5e42"), q: flat("#3e3424"),
        // the ram's horn
        z: flat("#4e4028"), Z: flat("#7e6a44"), x: flat("#b09868"),
        // the ember in his ribs, and its dark
        n: flat("#141016"), y: flat("#6af0c8"), Y: flat("#d2fff2"), G: flat("#24a088"), f: flat("#6af0c8"), U: flat("#d2fff2"),
        // his bare face, the eyes, the beak
        h: flat("#3a3236"), H: flat("#5e5458"), j: flat("#7e7478"), B: flat("#d8d0d2"), b: flat("#9a9298"), D: flat("#5a5258"),
        // the white ruff
        w: flat("#ece4d4"), W: flat("#bfb6a6"), g: flat("#857e72"),
        // the cape, its grave-green lining
        c: flat("#121016"), a: flat("#201e28"), A: flat("#2c2a36"), V: flat("#3e3c4c"), E: flat("#2e413a"),
        // the shield's hide and stitches
        s: flat("#2e2620"), S: flat("#463a2e"), K: flat("#6a5440"),
        // boots
        L: flat("#221c20"), M: flat("#3e363a"),
        // the jawbone axe: blade, teeth, femur haft, leather wrap
        P: flat("#ece2c8"), p: flat("#c4b896"), Q: flat("#a8966e"), v: flat("#6e5e42"), T: flat("#fff8e8"), N: flat("#141016"), I: flat("#ece2c8"), i: flat("#c4b896"), J: flat("#fff8e8"), d: flat("#6e4a30"), k: flat("#3a2a20"),
        // the shield's rim of vertebrae, the skull boss
        "<": flat("#fff8e8"), ">": flat("#ece2c8"), "{": flat("#c4b896"), "}": flat("#a8966e"), "~": flat("#6e5e42"), "^": flat("#fff8e8"), "*": flat("#ece2c8"), "%": flat("#c4b896"), "&": flat("#141016"), "@": flat("#6af0c8"), "$": flat("#a8966e"), "#": flat("#6e5e42"),
        // the sleeve, a step lighter than the cape
        u: flat("#46445a"), l: flat("#5e5c74"), m: flat("#7a7892"),
        // glove
        C: flat("#3a2a20"), F: flat("#6e4a30"),
      },
      rows: [
        "3. v 2p 5. 2t 4o",
        "2. T 3p 3. 2t 3o r 2o O o",
        ". N 3P p 2. t o O 4o r 2q 2O",
        "T p 2P p Q 2. o O z 3Z 4o 3O o",
        "N p P p P Q 2. z Z z 2. Z x O 7o O",
        "T p P 2p Q 2. z Z . z x . Z h H h 3O R O o",
        "N 3p Q v 2. z Z . z 2Z x h H j 2h U f h D 2B",
        ". T p Q . i 3. z Z x 2. h 2H 2h n 3h D 4B",
        "2. T p . I 4. 2z x . h 2H 5h 2. 2b B b",
        "3. v . i 8. h H 5h 5. b B",
        "5. d 8. g W w W 2h",
        "5. d a A 2t o a g W 4w W",
        "5. k a t 3o g W w W 3w W g",
        "4. u l m o 3O r 3n o",
        "3. c u l m 2O 2r G 2o 2O",
        "3. c u l m 2r R 2o y G n o 5. > < >",
        "3. c u l m a r G y Y 2o 2O 3. 2< > < 2> <",
        "3. c C F C a O R 2o y G n o . < > 2~ S K S 2~ 2>",
        "3. c 3C a r G 2y 2o 2O . < ~ S ^ 3* 2s ~ <",
        "3. c W i A a O R 2o G 2n o > ~ S ^ 3* 2% K s ~ >",
        "3. c g I A a r 3n 3o O < ~ S * & 2* & % 2s ~ <",
        "2. r o r i r o r o r 2o n y 2< 2S * @ * % @ % 3s 2<",
        "2. 2c A I c A a c A a c A a 2} 3K 2* 2% s 3K 2}",
        "2. 2c A i c A a c A a c A a 2{ 3S * 2& # 4s 2{",
        "2. 2c A I c A a c A a c A a c { ~ 2s K % $ s K 2s ~ {",
        "2. 2c A i c A a c A a c A a c } ~ s K 2s K 2s K s ~ }",
        "2. 2c A I c A a c A a c A a c . { ~ 3s K 3s ~ {",
        "2. 2c A i c A a c A a c A a c . { } 2~ s K s 2~ 2}",
        ". c g . A I . t O r A 2. t O r 3. 2{ } { 2} {",
        ". c W 2A i V a o R V 3a o R 5. } { }",
        ". c E 2A I V a o R V 3a o R",
        ". c . 2A i V a O r V 3a O r",
        "2. E A . I V t O r V 2a t O r",
        "5. i . L 3M t . L 3M t",
        "5. J 6L t 6L",
        "6. 6L . 6L",
      ],
      // "bare": the axe put away and the far arm hanging; "front": turned to you, the shield before
      // him, the axe drawn by the clips.
      views: {
        bare: [
          "11. 2t 4o",
          "9. 2t 3o r 2o O o",
          "8. t o O 4o r 2q 2O",
          "8. o O z 3Z 4o 3O o",
          "8. z Z z 2. Z x O 7o O",
          "8. z Z . z x . Z h H h 3O R O o",
          "8. z Z . z 2Z x h H j 2h U f h D 2B",
          "9. z Z x 2. h 2H 2h n 3h D 4B",
          "10. 2z x . h 2H 5h 2. 2b B b",
          "14. h H 5h 5. b B",
          "14. g W w W 2h",
          "5. c a A 2t o a g W 4w W",
          "5. c a t 3o g W w W 3w W g",
          "5. u l m 3O r 3n o",
          "3. c a u l m O 2r G 2o 2O",
          "3. c W u l m r R 2o y G n o 5. > < >",
          "3. c g u l m r G y Y 2o 2O 3. 2< > < 2> <",
          "3. c W u l m O R 2o y G n o . < > 2~ S K S 2~ 2>",
          "3. c W u l m r G 2y 2o 2O . < ~ S ^ 3* 2s ~ <",
          "3. c W u l m O R 2o G 2n o > ~ S ^ 3* 2% K s ~ >",
          "3. c g C F C r 3n 3o O < ~ S * & 2* & % 2s ~ <",
          "2. r o r 3C r o r 2o n y 2< 2S * @ * % @ % 3s 2<",
          "2. 2c A a c A a c A a c A a 2} 3K 2* 2% s 3K 2}",
          "2. 2c A a c A a c A a c A a 2{ 3S * 2& # 4s 2{",
          "2. 2c A a c A a c A a c A a c { ~ 2s K % $ s K 2s ~ {",
          "2. 2c A a c A a c A a c A a c } ~ s K 2s K 2s K s ~ }",
          "2. 2c A a c A a c A a c A a c . { ~ 3s K 3s ~ {",
          "2. 2c A a c A a c A a c A a c . { } 2~ s K s 2~ 2}",
          ". c g . A 2. t O r A 2. t O r 3. 2{ } { 2} {",
          ". c W 2A c V a o R V 3a o R 5. } { }",
          ". c E 2A c V a o R V 3a o R",
          ". c . 2A c V a O r V 3a O r",
          "2. E A . c V t O r V 2a t O r",
          "7. L 3M t . L 3M t",
          "6. 6L t 6L",
          "6. 6L . 6L",
        ],
        front: [
          "9. 2t 10o",
          "7. 2t 3o r 4o r 5o",
          "6. t O 14o O o",
          "5. z 2Z z O 4o 2O 4o O z 2Z z",
          "4. z Z 2. Z x 2O o 4O o 2O 2Z 2. Z z",
          "4. z Z . z . Z 3h 4O 3h Z . z . Z z",
          "4. z Z . z Z x h U f h 2O h f U h 2Z z . Z z",
          "5. z Z x . h H 10h . 2Z z",
          "6. 2z . h H j 2h 2D 2h H 2h . 2z",
          "9. 5h 2B 5h",
          "5. 2t o 2. 4h 2B 4h 2. 3o",
          "4. t 3o 2a g W 2w B b 2W 2g 2a 4o",
          "3. t o 3O g W 2w W w O b W g 2W 2g 3O 2o",
          "2. t o 2O 2r 2n 10o 2n 2r 2O 2o",
          "2. r m l u 2a 2R 3n G 2O G 3n 2R 2a u 2l r",
          "3. m l u 2a 2n 10o 2n 2a u 2l",
          "3. m l u 2a 2R 2n G y 2O y G 2n > < > a u 2l",
          "3. m l u 2a 2n 8o 2< > < 2> < 2l",
          "3. m l u 2a 2R 2n G y 2O < > 2~ S K S 2~ 2>",
          "3. m l u 2a 2n 6o < ~ S ^ 3* 2s ~ <",
          "3. F 2C 2a 2R 4n o > ~ S ^ 3* 2% K s ~ >",
          "3. o r o r o r o r o r o n < ~ S * & 2* & % 2s ~ <",
          "3. c A a c A a c A a c A 2< 2S * @ * % @ % 3s 2<",
          "3. c A a c A a c A a c A 2} 3K 2* 2% s 3K 2}",
          "2. 2c A a c A a c A a c A 2{ 3S * 2& # 4s 2{",
          "2. 2c A a c A a c A a c A a { ~ 2s K % $ s K 2s ~ {",
          "2. 2c A a c A a c A a c A a } ~ s K 2s K 2s K s ~ }",
          "2. 2c A a c A a c A a c A 2a { ~ 3s K 3s ~ { c",
          "2. c . A 2. A . t O r . A 2. { } 2~ s K s 2~ 2} c",
          "2. c E A V 4a o R 6a 2{ } { 2} { a E c",
          "2. c E A V 4a o R 6a R o } { } a A a E c",
          "2. c E A V 4a O r 6a r O 4a A a E c",
          "2. c E A V 3a t O r 6a r O o 3a A a E c",
          "7. L 3M t 6. o 3M L",
          "6. 6L t 4. o 6L",
          "6. 6L 6. 6L",
        ],
      },
    });
    ANIM[NAME] = {
      head: { chars: "toORrqzZxnfUhHjBbD", rows: [0, 10], cols: [6, 29] }, eyes: { chars: "fU", to: "h" }, glow: { f: GF2, U: "#ffffff" }, top: [13, -6],
      gear: { chars: "<>{}~sSK^*%&@$#", rows: [14, 30], cols: [14, 30] },
      // Raps the shield's rim with the axe haft; the ember in his ribs answers.
      work: [{ ms: 260 }, { gear: [-1, 0], ms: 140 }, { gear: [1, 0], recolor: { y: GF2, G: GF }, vfx: [["burst", 28, 22, 2, "#c4b896"]], ms: 200 }, { ms: 320 }],
    };
    // Idle: the ember in his ribs breathes, brightening and dimming; he looks back over his shoulder,
    // the horns turning with him.
    IDLE[NAME] = idleOf([
      { ms: 420 },
      { recolor: { G: GF, y: GF2 }, ms: 360 },
      { recolor: { G: GF, y: GF2, Y: "#ffffff" }, band: 1, ms: 300 },
      { recolor: { G: GF }, ms: 300 },
      { head: [-1, 0], ms: 460 }, { head: [-1, 0], blink: 1, ms: 120 }, { head: [-1, 0], ms: 260 },
      { ms: 300 },
    ]);
  }
  // ── The Stonegate Keeper: a slender-billed vulture who has kept the crypt's door so long the stone
  //    has crept up him: a stone collar and shoulder under a mantle of grave-moss, his robe gone to
  //    stone below the knee, his feet stone. The door itself is his tower shield, a carved skull under
  //    its burning keyhole; his weapon a headstone bound to a haft. Hand-shaded, light from the upper
  //    left, so every region is a flat colour; the hammer and the door have chars of their own.
  {
    const NAME = "Stonegate Keeper";
    WARRIORS.push({
      name: NAME, species: "Slender-billed vulture", waist: 33, era: 3,
      regions: {
        // stone: crevice to highlight; grave-moss and a mushroom cap
        k: flat("#1c1a22"), s: flat("#3e3c48"), S: flat("#5a5866"), T: flat("#7a7886"), X: flat("#a2a0ae"), g: flat("#243c2a"), G: flat("#3e6040"), H: flat("#6a9050"), q: flat("#d8c8a0"),
        // his bare head, the slender beak, the eyes
        h: flat("#2a282e"), j: flat("#48464e"), J: flat("#6a6872"), K: flat("#8a8892"), D: flat("#56535e"), E: flat("#a6a2ac"), B: flat("#d8ceb8"), b: flat("#a49a84"), f: flat("#6af0c8"), U: flat("#d2fff2"),
        // ghost-fire in the stone's cracks
        n: flat("#0c0a10"), e: flat("#24a088"), w: flat("#3e6040"), W: flat("#6a9050"),
        // the robe, its folds
        c: flat("#101614"), a: flat("#18221e"), A: flat("#22302a"), V: flat("#30443a"), O: flat("#405848"),
        // the belt cord and the ring of keys
        x: flat("#3a2a1c"), i: flat("#7a7a88"), I: flat("#a8a8b6"),
        // the sleeve
        u: flat("#30443a"), l: flat("#405848"), m: flat("#56705e"),
        // glove
        C: flat("#3a2a20"), F: flat("#6e4a30"),
        // the headstone hammer: stone, moss, iron bands, the haft
        N: flat("#1c1a22"), P: flat("#5a5866"), Z: flat("#a2a0ae"), p: flat("#7a7886"), t: flat("#3e3c48"), v: flat("#243c2a"), Q: flat("#a8a8b6"), R: flat("#7a7a88"), d: flat("#3a2a1c"), z: flat("#5a4430"),
        // the crypt door: stone, moss, the keyhole's fire, the iron hinges
        "<": flat("#1c1a22"), ">": flat("#5a5866"), "{": flat("#7a7886"), "}": flat("#a2a0ae"), "~": flat("#3e3c48"), "&": flat("#0c0a10"), "@": flat("#6af0c8"), "$": flat("#24a088"), "^": flat("#3e6040"), "*": flat("#243c2a"), "%": flat("#6a9050"), "#": flat("#a8a8b6"),
      },
      rows: [
        "3. 5N 5. 5h",
        "2. N P 2Z p P N 2. 2h 2j 3J h",
        ". N P Z p N 2p P N h 2j J 2K 2J j h",
        ". N P Z 3N p P N h j J K 2J 2j 2k h",
        ". N P 2p N 2p P N 2j 2J 3j n U j h 2D 3E",
        ". N P 2p N p P t N 7j n f j h D 4E 2B",
        ". N v w W w v w v N h 9j h . D 3E B b",
        ". N Q R Q R Q R Q N . h 7j h 6. b",
        "4. N d N 4. k 2h 3j 2h",
        "5. d 4. k S 5T S k",
        "5. z 2. s 2k S s S s S s S 2k",
        "5. d g 2H g 2T S s g 5. 4<",
        "5. z 3H G g S s g H g & # 2& # & } > 2<",
        "4. u l m G g 2H g G 2H G g < > { } 2{ } { > <",
        "3. g u l m G H 2G q 4G < > { 6< { > <",
        "3. g u l m g G g G g G g A g < > { < > 2{ > < { ~ <",
        "3. g u l m a g V 2g O g 2A < > < > { 2} { > < > <",
        "3. g C F C a O g A a O V g A < > < 2{ 2& 2{ < ~ <",
        "4. 3C a O g A a O V 2A < > < { > 2@ > { < ~ <",
        "4. c d A a O V 2A a O V A < > < 2{ 2@ 2{ < ~ <",
        "4. c z A a O V 2A a O V A < > < > { @ $ { > < ~ <",
        "4. c d A a O V 2A a O V A < > < > 4{ > < ~ <",
        "3. T x z T 2x T i I i 2x T < > { 6< { ~ <",
        "3. c a d a O V i A a O I 2A & # 2& # & { > { > ~ <",
        "3. c a R a O V A i I i V 2A < > 5} > { $ ~ <",
        "3. c a d a G V A x a x V G A < > } & 2} & > { $ ~ <",
        "3. c G z a X V G i G I O T A < > } @ 2} @ > { > ~ <",
        "3. c s d G X G S I S i G T G < > { 4} > { > ~ <",
        "2. k G S z k T 2S G s k T 2S < > { } 2& } { 2> ~ <",
        "2. k s S d e k 3S k X T 2S < > $ > 2{ > { > 2~ <",
        "2. k s S z e 2k 2S k X T 2S < > $ > 2{ > { > 2~ <",
        "2. k s S d X s S T S 2s S T S < ^ > { 2> { > ~ ^ ~ <",
        "2. k s S R s S T X 2s S T X s < * ^ % ^ * ^ % ^ 2* <",
        "5. d k S 2T S k S 2T S k 10<",
        "5. z 11k",
        "",
      ],
      // "bare": the hammer put away and the far arm hanging; "front": turned to you, the door before
      // him, the hammer drawn by the clips.
      views: {
        bare: [
          "13. 5h",
          "11. 2h 2j 3J h",
          "10. h 2j J 2K 2J j h",
          "10. h j J K 2J 2j 2k h",
          "9. h 2j 2J 3j n U j h 2D 3E",
          "9. h 7j n f j h D 4E 2B",
          "10. h 9j h . D 3E B b",
          "11. h 7j h 6. b",
          "11. k 2h 3j 2h",
          "10. k S 5T S k",
          "8. s 2k S s S s S s S 2k",
          "6. g 2H g 2T S s g 5. 4<",
          "5. g 3H G g S s g H g & # 2& # & } > 2<",
          "4. g u l m g 2H g G 2H G g < > { } 2{ } { > <",
          "3. g G u l m H 2G q 4G < > { 6< { > <",
          "3. g G u l m G g G g G g A g < > { < > 2{ > < { ~ <",
          "3. g c u l m g V 2g O g 2A < > < > { 2} { > < > <",
          "3. g c u l m O g A a O V g A < > < 2{ 2& 2{ < ~ <",
          "4. c u l m O g A a O V 2A < > < { > 2@ > { < ~ <",
          "4. c u l m O V 2A a O V A < > < 2{ 2@ 2{ < ~ <",
          "4. c C F C O V 2A a O V A < > < > { @ $ { > < ~ <",
          "4. c 3C O V 2A a O V A < > < > 4{ > < ~ <",
          "3. T 2x T 2x T i I i 2x T < > { 6< { ~ <",
          "3. c a A a O V i A a O I 2A & # 2& # & { > { > ~ <",
          "3. c a A a O V A i I i V 2A < > 5} > { $ ~ <",
          "3. c a G a G V A x a x V G A < > } & 2} & > { $ ~ <",
          "3. c G S a X V G i G I O T A < > } @ 2} @ > { > ~ <",
          "3. c s S G X G S I S i G T G < > { 4} > { > ~ <",
          "2. k G S s k T 2S G s k T 2S < > { } 2& } { 2> ~ <",
          "2. k s S s e k 3S k X T 2S < > $ > 2{ > { > 2~ <",
          "2. k s S s e 2k 2S k X T 2S < > $ > 2{ > { > 2~ <",
          "2. k s S s X s S T S 2s S T S < ^ > { 2> { > ~ ^ ~ <",
          "2. k s S 2s S T X 2s S T X s < * ^ % ^ * ^ % ^ 2* <",
          "6. k S 2T S k S 2T S k 10<",
          "6. 11k",
          "",
        ],
        front: [
          "13. 4h",
          "11. 2h j J 2j 2h",
          "10. h j J 2K 2J 2j h",
          "10. h j 2k 2D 2k j h",
          "9. h 2j n U 2E f n 2j h",
          "9. h 2j n f 2E f n 2j h",
          "10. h 3j 2E 3j h",
          "11. h 2j 2E 2j h",
          "11. k 2h 2E 2h k",
          "10. k S 2T 2B 2T S k",
          "4. s S T X s 2k S s S 2b S s S 2k s 2T S s",
          "3. g 2H g T S s g 2H g 2. g 2G g s S T g 2G g",
          "2. g 3H G g S g 2H 2G 2g 4G g S g 4G g",
          ". g H 2G g 2H g G H 2G g 2G g 2G 4< G g 3G g",
          ". g 2G g G H 2G q 2G g 2G & # 2& # & } > 2< g 2G g",
          ". g G g a g G g G g G g V g 2G < > { } 2{ } { > < g G g",
          ". g m l u A g O 2g a g V A g < > { 6< { > < l g",
          ". g m l u A a g V A a O g 2A < > { < > 2{ > < { ~ < l g",
          "2. m l u A a O V A a O V 2A < > < > { 2} { > < > < l",
          "2. m l u A a O V 2A a O V A < > < 2{ 2& 2{ < ~ < l",
          "2. m l u A a O V 2A a O V A < > < { > 2@ > { < ~ < l",
          "2. F 2C A a O V 2A a O V A < > < 2{ 2@ 2{ < ~ < C",
          "2. 3C x T 2x i I i T 2x < > < > { @ $ { > < ~ < C",
          "2. c a A a O V i A a O V 2A < > < > 4{ > < ~ < c",
          "2. c a A a O V A i I i V 2A < > { 6< { ~ < c",
          "2. c a A G O G A x a x G A G & # 2& # & { > { > ~ < c",
          "2. G a G s O T A i A I X V S < > 5} > { $ ~ < G",
          "2. k a S s G T G S A s X G S < > } & 2} & > { $ ~ < k",
          ". k s G s X T 3S G k T 2S < > } @ 2} @ > { > ~ < s k",
          ". k s S s X k 3S k X T 2S < > { 4} > { > ~ < s k",
          ". k s S s X T k 2S k X T 2S < > { } 2& } { 2> ~ < s k",
          ". k s S s X T S s S T X T 2S < > $ > 2{ > { > 2~ < s k",
          ". k s S s X T s S T X s T 2S < > $ > 2{ > { > 2~ < s k",
          "7. k S 2T S k 2. < ^ > { 2> { > ~ ^ ~ <",
          "7. 6k 2. < * ^ % ^ * ^ % ^ 2* <",
          "16. 10<",
        ],
      },
    });
    ANIM[NAME] = {
      head: { chars: "hjJKDEBbnfU", rows: [0, 8], cols: [8, 29] }, eyes: { chars: "fU", to: "h" }, glow: { f: GF2, U: "#ffffff" }, top: [13, -6],
      gear: { chars: "<>{}~&@$^*%#", rows: [11, 33], cols: [15, 28] },
      // Knocks on his door with the hammer's foot; the keyhole answers.
      work: [{ ms: 300 }, { gear: [-1, 0], ms: 140 }, { gear: [1, 0], recolor: { "@": GF2, $: GF }, vfx: [["burst", 28, 20, 2, "#7a7886"]], ms: 200 }, { ms: 340 }],
    };
    // Idle: he stands so still the stone could take him. The keyhole on his door flickers; he turns
    // his head to it and back; a drop of water falls from the moss.
    IDLE[NAME] = idleOf([
      { ms: 500 },
      { recolor: { "@": GF2, $: GF }, ms: 200 }, { ms: 300 },
      { head: [1, 1], ms: 520 }, { head: [1, 1], blink: 1, ms: 140 }, { head: [1, 1], ms: 300 },
      { vfx: [["dots", "#8ab4ff", 4, 19]], ms: 160 }, { vfx: [["dots", "#8ab4ff", 4, 23]], ms: 160 }, { vfx: [["dots", "#8ab4ff", 3, 27]], ms: 160 },
      { ms: 300 },
    ]);
  }
}
