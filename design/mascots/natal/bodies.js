// The Christmas flock, a pack from outside the app (docs/contributing/animations.md, packs): three
// vultures dressed for the season, drawn on the Warriors' engine (../warriors/v3) and exported by
// export.mjs into pack/, never into the app's own casts. Light from the upper left, the ink outline
// added by the engine.
{
  const G = rowsOf;

  // ── The Yule Courier: a king vulture in the red coat, a sack of gifts over his back. ──
  {
    const NAME = "Yule Courier";
    WARRIORS.push({
      id: "courier", name: NAME, species: "King vulture", waist: 20, era: 1,
      regions: {
        // the hat and the coat: lit red to the deepest fold; the white fur and its shade
        R: flat("#e8463c"), r: flat("#b82a2e"), Q: flat("#7a1622"),
        C: flat("#d63a36"), c: flat("#a82630"), x: flat("#741a24"), X: flat("#4a1018"),
        W: flat("#f6f2ec"), w: flat("#c8ccd8"),
        // the king vulture's bare head: the orange caruncle, the orange and purple skin, the eye
        H: flat("#f6b23a"), h: flat("#e8782e"), j: flat("#a8406a"), J: flat("#6a2a52"),
        k: flat("#0c0a10"), e: flat("#f4f0e0"), B: flat("#1e1a1e"), b: flat("#e8542e"),
        // the belt and its buckle, the mitten, the boots
        g: flat("#1c1a20"), G: flat("#d0a64a"), y: flat("#f2d98a"), m: flat("#2a7a46"), M: flat("#1a5232"),
        N: flat("#34323c"), n: flat("#6a6874"),
        // the sack: lit burlap to its shadowed folds, the rope that ties it
        S: flat("#c8a06a"), s: flat("#9a7448"), t: flat("#6a4c2e"), T: flat("#4a3420"),
      },
      marks: [],
      glints: [[13, 1], [20, 21]],
      rows: G([
        "............QrRRr",
        ".........QQrrRRRRRr",
        ".....wW.QQrrrRRRRRRr",
        "....wWWWQrrrrRRRRRRRr",
        "....wwWw..QrrrrRRRRRRR",
        ".....ww..WWWWWWWWWWWWWW",
        "...TT....wwwwWWWWWWWWWw",
        "..TSST....JJjjhhhhhhHHH",
        ".tSSSSs...JjjhhhhekhhhBbb",
        ".tSSSSSs..JjjjhhhhhhhBBbbb",
        "tsSSSSSs...JJjjjhhhh..Bbb.b",
        "tsSSSSSSs..WJJjjjjW......b",
        "tsSSSSSSsWWWWWWWWWWWw",
        "tssSSSSSswwWWWWWWWWWWw",
        "ttsSSSSSscCCCCCCCcCCWWw",
        "ttssSSSSsxcCCCCmmCCCCWw",
        "tttsSSSSsxcCCCmmMCCCCWw",
        "Ttsss.SSsxccCCMMCCCCCWw",
        ".ttsssSssxccCCCCCCCCCWw",
        "..ttsssssxxccCCCCCCCcWw",
        "...tttssxxxccccCCCCccWw",
        "....tt.ggggggggggGGygWg",
        "........gggggggggGyGgWg",
        ".........xxcccccCCCCcWw",
        ".........xxccccCCCCCcWw",
        "........XxxcccccCCCCcWw",
        "........XxxccccccCCCcWw",
        "........XxxcccccCCCCcWw",
        "........XxxccccccCCCcWw",
        ".......XXxxccccccccCcWw",
        "......XXxxxcccccccccWWw",
        "......wwwwWWWWWWWWWWWWw",
        ".......wwwwwwWWWWWWWww",
        "..........NNn...NNn",
        "..........NNNn..NNNn",
        ".........NNNNNn.NNNNNn",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "HhjJkeBbRrQWw", rows: [0, 10], cols: [4, 27] }, eyes: { chars: "e", to: "h" }, glow: { G: "#fff1a8", y: "#ffffff" }, top: [17, -1],
      gear: { chars: "SstT", rows: [6, 21], cols: [0, 9] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 160 }, { ms: 300 }],
    };
    IDLE[NAME] = idleOf([{ ms: 600 }, { blink: 1, ms: 120 }, { ms: 500 }, { gear: [0, 1], ms: 260 }, { ms: 400 }]);
  }

  // ── The Tinsel Tinker: an Egyptian vulture in green, a toymaker's hammer in his hand. ──
  {
    const NAME = "Tinsel Tinker";
    WARRIORS.push({
      id: "tinker", name: NAME, species: "Egyptian vulture", waist: 21, era: 1,
      regions: {
        // the hat and the tunic: lit green to the fold; the red trim; the bell
        V: flat("#4ac86a"), v: flat("#2e9a4e"), u: flat("#1e6a38"), U: flat("#134628"),
        R: flat("#e8463c"), r: flat("#a82630"), y: flat("#f2d98a"), Y: flat("#c8962e"),
        // the Egyptian vulture: the yellow face, the white shaggy plumage and its shade, the eye, the beak
        F: flat("#f6d04a"), f: flat("#d8a62e"), P: flat("#f4f0e6"), p: flat("#cfc8b8"), o: flat("#9a9080"),
        k: flat("#0c0a10"), e: flat("#c86a2a"), B: flat("#2a2422"), b: flat("#e8c070"),
        // the striped stockings, the curled shoes
        S: flat("#f4f0e6"), s: flat("#d63a36"), N: flat("#2e9a4e"), n: flat("#1e6a38"),
        // the hammer: the iron head lit and dark, the wooden handle; his hand
        I: flat("#b4bccb"), i: flat("#5a6070"), w: flat("#9a6a3a"), W: flat("#5e4024"), h: flat("#f6d04a"),
      },
      marks: [],
      glints: [[3, 0], [24, 13]],
      rows: G([
        "..yy",
        ".yYy.VV",
        "..y.VVvv",
        ".....VVvvu",
        "......VVvvuu",
        ".......VvvvvuU",
        ".......RRRRRRRRr",
        "........rrrrrrrr",
        "........PPpFFFFF",
        ".......PPpFFFFFFF",
        "......PPppFFkeFFfBb",
        "......PPpFFFFFFFfbbbb",
        ".....PPpppFFFFFf..bb.b",
        ".....PPpp.pfffff......b",
        "....PPpp.RRRRRRRr...IIi",
        "....Ppp.RRrrrrrrrR..IIii",
        "....pp.VVVVVVvvvvhh.wIi",
        "....pp.VVVVVVvvvvhhw",
        "...ppo.VVVVVvvvvwwW",
        "...po..VVVVVvvvwW",
        "...oo..VVVVvvvvuu",
        "..oo...yyyyyYYyyyy",
        "..o....VVVVvvvvuuu",
        ".......VVVVvvvvuuuU",
        "......VVVVVvvvvuuuU",
        "......VVVVvvvvuuuUU",
        ".....RRRRRRRRRRRRRRr",
        ".....rrrrrrrrrrrrrrr",
        "..........SS...SS",
        "..........ss...ss",
        "..........SS...SS",
        "..........ss...ss",
        "..........SS...SS",
        "..........NN...NN",
        ".........NNNNy.NNNNy",
        "........nNNNN..nNNNN",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "yYVvuURrPpFfoekBb", rows: [0, 13], cols: [0, 22] }, eyes: { chars: "e", to: "F" }, glow: { y: "#ffffff", Y: "#f2d98a" }, top: [14, -1],
      gear: { chars: "IiwWh", rows: [14, 19], cols: [16, 24] },
      work: [{ gear: [0, -2], ms: 160 }, { ms: 200 }, { gear: [0, -2], ms: 160 }, { ms: 300 }],
    };
    IDLE[NAME] = idleOf([{ ms: 500 }, { blink: 1, ms: 120 }, { gear: [0, -1], ms: 200 }, { ms: 500 }]);
  }

  // ── The Frost Caroler: a bearded vulture in a knitted scarf, a lantern held out for the song. ──
  {
    const NAME = "Frost Caroler";
    WARRIORS.push({
      id: "caroler", name: NAME, species: "Bearded vulture", waist: 22, era: 1,
      lamp: { x: 26, y: 22, r: 7, c: "#ffd27a" },
      regions: {
        // the bearded vulture: the rust-orange head and chest, lit to shade; the black mask and beard; the red eye ring
        O: flat("#f0a860"), o: flat("#d07a3a"), a: flat("#a85a2a"), D: flat("#1e1a1e"), d: flat("#3a3238"),
        k: flat("#0c0a10"), e: flat("#e8463c"), B: flat("#5a5250"), b: flat("#8a8280"),
        // the slate-grey wings and back, lit edge to fold
        G: flat("#7a8294"), g: flat("#565c6c"), q: flat("#3a3e4a"), Q: flat("#262830"),
        // the scarf: red and cream stripes, its fringe; the earmuffs
        R: flat("#d63a36"), r: flat("#8a2028"), C: flat("#f4ead2"), c: flat("#c8b890"), M: flat("#f4f0e6"), m: flat("#a82630"),
        // the lantern: its brass frame, its glass and flame; the pole; the talons
        L: flat("#d0a64a"), l: flat("#7a5a26"), Y: flat("#fff1a8"), y: flat("#ffb347"), w: flat("#5e4024"), t: flat("#6a6458"), T: flat("#3a3832"),
      },
      marks: [],
      glints: [[15, 3]],
      rows: G([
        ".........mm",
        "........mMMm",
        "........mMMOOOOO",
        "........OOOOOOOOOO",
        ".......oOOOOOOOOOOO",
        ".......oOOODDkeDDBBb",
        ".......aoOOODDDDDBBbbb",
        "........aoOOOODDdBBBbbb",
        "........aaooOOODDd.BBbb.",
        "..........aoooDDD....b",
        ".........RRCCRRCCRRr",
        "........RRCCRRCCRRCCr",
        ".......GgRRrrRRrrRRrr",
        "......GGggaoORrOOOooo",
        ".....GGgggaoOcRCOOOooo",
        ".....GGgggaoOOCRrOOooaa",
        "....GGggggqaoOcRCOOooaa.wl",
        "....GGggggqaooOCRrOooaa.wl",
        "...GGgggggqqaoOcRCOooa..w",
        "...GGgggggqqaooOCRroaa..w",
        "...GGggggqqqaoooccrra..LLL",
        "...GGggggqqqaaooo.r.a.LYYL",
        "..GGgggggqqqqaaoo....wlyYyl",
        "..GGggggqqqqqaaaoo...wlYyYl",
        "..GGggggqqqqQaaaoo....LLLL",
        ".GGgggggqqqqQQaaa.......ll",
        ".GGggggqqqqQQQaaa",
        ".GGgggqqqqqQQQaa",
        "GGgggqqqqQQQaa",
        "Gggqqqq.QQQQa",
        "ggqqq...QQQ",
        "gqq.....tt..tt",
        "q.......tt..tt",
        "........tt..tt",
        ".......tttT.tttT",
        "......tTtT.tTtT",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "mMOoaDdkeBb", rows: [0, 9], cols: [6, 24] }, eyes: { chars: "e", to: "D" }, glow: { Y: "#ffffff", y: "#fff1a8" }, top: [15, -1],
      gear: { chars: "LlYyw", rows: [15, 26], cols: [22, 29] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 200 }, { ms: 300 }],
    };
    IDLE[NAME] = idleOf([{ ms: 500 }, { gear: [0, -1], ms: 220 }, { ms: 300 }, { blink: 1, ms: 120 }, { ms: 500 }]);
  }
}
