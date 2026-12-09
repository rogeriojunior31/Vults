// Era IV, the Gunslingers: four who live by the trigger, and none of them a soldier. What binds them is
// gunpowder: brass on every one of them (shells, casings, buckles) and a scrap of red (a tie, a bandana,
// a scarf, a band). Idle only, for now.
{
  const BRASS = "#e8b84a", BRASS2 = "#fff1a8", FLASH = "#ffd25a", SMOKE = "#9a9aa4", SMOKE2 = "#6e6e78", EMBER = "#ff7a2a";
  Object.assign(RAMPS, {
    // A drawn sleeve over its own coat: the arm uses tones 1 and 0, so these sit two steps up to part from it.
    velvetArm: ["#42205a", "#7e44a2", "#9a5ec0", "#b47ad8"],
    suit:   ["#22222e", "#34344a", "#4a4a66", "#666684"],
    stripe: ["#3e3e4e", "#555568", "#6e6e84", "#8a8aa0"],
    shirt:  ["#9a9aa6", "#c4c4cc", "#e2e2e8", "#f6f6f8"],
    red:    ["#5a1414", "#8a1e1e", "#b82e2a", "#dc4a3a"],
    brassR: ["#6a4a14", "#a87a24", "#e0b048", "#f8e08a"],
    // The Mercenary's trench coat (and its darker collar and sleeves), the black under it, his shades.
    tan:    ["#5e4a2c", "#8e7448", "#b89a64", "#dcc290"],
    tanC:   ["#4a3a22", "#7a6240", "#a08454", "#c4a874"],
    ink:    ["#1e2028", "#2a2c36", "#383a46", "#4a4c5a"],
    shade:  ["#2e78c0", "#4ab4ff", "#7ccaff", "#c0e8ff"],
    // The Grenadier's leather sleeves: a step lighter than the jacket, so an arm reads in front of it.
    jacketS: ["#2a2a32", "#44444e", "#62626e", "#8a8a96"],
    gun:    ["#3a3e4a", "#5e6474", "#8a92a4", "#b8c0d0"],
    gunD:   ["#1e2028", "#2e313c", "#464a58", "#666b7c"],
    denim:  ["#1e2a3e", "#2e3e5a", "#44587a", "#62789c"],
    yHead:  ["#9a5a10", "#d08a20", "#f0b440", "#fad87a"],
    goldB:  ["#a07a24", "#d8a838", "#f2cc5a", "#fff0a0"],
    velvet: ["#2a1438", "#42205a", "#5e2e7e", "#7e44a2"],
    walnut: ["#3a2010", "#5a3418", "#7e4e26", "#a46e3c"],
    whiteH: ["#a8a8b4", "#cacad2", "#e6e6ec", "#fafafc"],
    pinkB:  ["#8a2a3a", "#c04a5a", "#e07a84", "#f4a8b0"],
    cereB:  ["#2e4a7a", "#4a6aa0", "#7090c4", "#9ab4e0"],
  });
  const G = (lines) => lines.map((s) => (s.replace(/\.+$/, "").match(/(.)\1*/g) ?? []).map((m) => (m.length > 1 ? m.length : "") + m[0]).join(" "));

  // ── The Velvet Mobster: fedora, pinstripes, a red tie, a cigar in the beak and a drum-fed gun at the hip. ──
  {
    const NAME = "Velvet Mobster";
    const MOB = [
        "..............................",
        "............hhhhh.............",
        "..........hhhhhhhhh...........",
        "..........hhhhhhhhh...........",
        "..........BBBBBBBBB...........",
        "......hhhhhhhhhhhhhhhhh.......",
        ".........wwwwwwwwwwwww........",
        ".........wwwwwwwkyywwcc.......",
        ".........wwwwwwwwwwwwcbbbb....",
        "..........wwwwwwwwwGGGE.bb....",
        "...........wwwwww.............",
        "......uuuuuLWWWLuuuuuu........",
        ".....uuUuuuLWrWLuuUuuu........",
        "....aauUuuuLWrWLuQQuUuaa......",
        "....aauUuuuuLrLuuuUuuUaa......",
        "....aauUuuuuuruuuuUuuUaa......",
        "....aauUuuuuuruuuuUuuUaa......",
        "....aauUuuuuuuuuuuUuuUaa......",
        "...aauuUuuuuuuuuuUuuuUaa......",
        "..oo..mmmmmmmmmmmmmm..........",
        "..ooooommmmmmmmmmmmmmMnMnMnMn.",
        "..oooooommmmmmmmmmmmmmmmmmmmn.",
        "...oo..uuuDDDuuHHUuuHHo.......",
        ".......uuDDDDDooUuuoo.........",
        ".......uuDDZDDuuUuuu..........",
        ".......uuDDDDDuuUuuuU.........",
        ".......uuuDDDuuuuUuuu.........",
        ".......uuuUuuu.uUuuu..........",
        ".......uuuUuu..uUuuu..........",
        ".......uuUuu...uUuuu..........",
        ".......uuUuu...uUuuu..........",
        ".......uuUuu...uUuuu..........",
        ".......uuuuu...uuuuu..........",
        ".......uuuuu...uuuuu..........",
        "......FFfff....FFfff..........",
        ".....ffffff...ffffff..........",
    ];
    // The jacket's hem, trousers and hands where the gun was.
    const BARE = [
      "...HHuuUuuuuuuuuuUuuuUHH......",
      "...HHuuUuuuuuuuuuUuuuUHH......",
      ".....uuUuuuuuuuuuUuuuU........",
      ".......uuuUuuuuuUuuu..........",
      ".......uuuUuuuuuUuuu..........",
      ".......uuuUuuuuuUuuu..........",
      ".......uuuUuuuuuUuuu..........",
      ".......uuuUuuu.uUuuu..........",
      ...MOB.slice(27),
    ];
    // The head seen from the front: the fedora square on, an eye each side, the cere and the hooked
    // beak in the middle, the cigar out of its corner.
    const FRONT = [
      "..............................",
      "...........hhhhhh.............",
      ".........hhhhhhhhhh...........",
      ".........hhhhhhhhhh...........",
      ".........BBBBBBBBBB...........",
      "......hhhhhhhhhhhhhhhh........",
      "........wwwwwwwwwwww..........",
      "........wkywwwwkywwcc.........",
      "........wwwwwwwwwwwcbbb.......",
      ".........wwwwwwGGGE.bb........",
      "..........wwwwwww.............",
    ];
    WARRIORS.push({
      name: NAME, species: "White-headed vulture", waist: 21, era: 4,
      regions: {
        h: "suit", B: "red", w: "whiteH", k: flat("#141218"), y: flat("#c8822a"), c: "cereB", b: "pinkB",
        G: "walnut", E: flat(EMBER), u: "suit", L: { ramp: "suit", tone: 0 }, Q: "shirt", U: flat("#7c7c9a"), W: "shirt", r: "red", a: "suit",
        o: "walnut", m: "gun", M: "gun", n: { ramp: "gun", tone: 0 }, H: "whiteH", D: "silver", Z: "brassR", F: "shirt", f: "suit",
      },
      marks: [],
      glints: [[13, 1]],
      rows: G(MOB),
      // His other views, with the drum gun put away and his gloved hands at his sides: "bare" as he
      // stands, "front" turned to face you, for the clips that speak to you.
      views: { bare: G([...MOB.slice(0, 19), ...BARE]), front: G([...FRONT, ...MOB.slice(11, 19), ...BARE]) },
    });
    ANIM[NAME] = {
      head: { chars: "hBwkycbGE", rows: [0, 10], cols: [5, 26] }, eyes: { chars: "ky", to: "w" }, glow: { E: "#ffd25a" }, top: [12, -7],
      gear: { chars: "omMnHDZ", rows: [18, 25], cols: [1, 29] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
    };
    // Takes a slow drag: the ember flares, three smoke rings climb out of the tile, and he taps the ash off.
    IDLE[NAME] = idleOf([
      { recolor: { E: FLASH }, glow: 1, ms: 220 },
      { recolor: { E: "#fff1a8" }, glow: 1, blink: 1, ms: 300 },
      { recolor: { E: FLASH }, ms: 200 },
      { head: [0, -1], vfx: [["ring", 23, 7, 1, 1, SMOKE, false]], ms: 170 },
      { head: [0, -1], vfx: [["ring", 24, 3, 2, 1, SMOKE, false], ["dots", SMOKE2, 22, 8]], ms: 190 },
      { head: [0, -1], vfx: [["ring", 25, -1, 3, 2, SMOKE, false], ["ring", 23, 6, 1, 1, SMOKE2, false]], ms: 210 },
      { vfx: [["ring", 26, -5, 3, 2, SMOKE2, true], ["ring", 24, 2, 2, 1, SMOKE, false]], ms: 220 },
      { vfx: [["ring", 25, -2, 3, 2, SMOKE2, true]], ms: 220 },
      { head: [0, 1], ms: 160 },
      { head: [0, 1], vfx: [["dots", SMOKE2, 21, 11, 22, 11]], ms: 140 },
      { vfx: [["dots", "#4a4a54", 21, 14, 21, 15]], ms: 160 },
      { vfx: [["dots", "#3a3a42", 21, 18]], ms: 200 },
    ]);
  }
  // ── The Dustwind Gunslinger: a wide hat, a striped poncho, a red bandana, a gun belt of brass and the
  //    revolver hanging easy in his hand. ──
  {
    const NAME = "Dustwind Gunslinger";
    const DW = [
      "..............................",
      "............hhhhh.............",
      "...........hhhhhhh............",
      ".....h.....HHHHHHH.....h......",
      ".....hhhhhhhhhhhhhhhhhhh......",
      "........FFFFFFFFFFFF..........",
      ".........fffffkekfbbb.........",
      ".........ffffffffbbbbbB..S....",
      "..........ffffffff...bBSS.....",
      "..........RRRRRRR.............",
      ".........RRRRRRRRR............",
      "........ppppRRRpppp...........",
      ".......ppppppRpppppp..........",
      "......ppppppppppppppp.........",
      "......sssssssssssssss.........",
      ".....qqqqqqqqqqqqqqqqq........",
      ".....sssssssssssssssss........",
      "....ppppppppppppppppppp.......",
      "....ppppppppppppppppppp.......",
      "....ssssssssssssssssHHmmmmmmm.",
      "....pppppppppppppppppHHmmm....",
      "....p.p.p.p.p.p.p.p.p.MM......",
      "......LZLLLLLLLZL.....M.......",
      "........dddd.dddd.............",
      "........dddd.dddd.............",
      "........dddd.dddd.............",
      "........dddd.dddd.............",
      "........dddd.dddd.............",
      "........dddd.dddd.............",
      "........dddd.dddd.............",
      "........dddd.dddd.............",
      "........BBBB.BBBB.............",
      "........BBBB.BBBB.............",
      "........BBBB.BBBB.............",
      ".......ZBBBB.ZBBBB............",
      "......BBBBBB.BBBBBB...........",
    ];
    // The poncho closed over the gun arm, and the revolver in a holster on the right hip, its grip up.
    const HOLSTER = [
      "....sssssssssssssssssss.......",
      "....ppppppppppppppppppp.......",
      "....p.p.p.p.p.p.p.p.p.p.......",
      "......LZLLLLLLLZLoMMo.........",
      "........dddd.dddd.oo..........",
      "........dddd.dddd.oo..........",
      "........dddd.dddd..o..........",
    ];
    // The head turned three-quarters to you: both eyes under the brim and the beak foreshortened.
    const FACE = [
      "........FFFFFFFFFFFF..........",
      ".........fkekfffkekbb.........",
      ".........ffffffffbbbbB..S.....",
      "..........ffffffff.bbBSS......",
    ];
    WARRIORS.push({
      name: NAME, species: "Rueppell's vulture", waist: 20, era: 4,
      regions: {
        h: "leather", H: "walnut", F: { ramp: "legsG", tone: 0 }, f: "legsG", k: flat("#141218"), e: flat("#e8a030"), b: "buff", B: { ramp: "beak", tone: 1 },
        R: "red", p: "rope", s: "snowH", q: "red", L: "walnut", Z: "brassR", d: "denim", m: "gun", M: "walnut", o: "leather", S: flat("#e8d27a"),
      },
      marks: [],
      glints: [[13, 1]],
      rows: G(DW),
      // His other views, the revolver in its holster and the hands under the poncho: "bare" as he
      // stands, "front" turned three-quarters to you, for the clips that speak to you.
      views: { bare: G([...DW.slice(0, 19), ...HOLSTER, ...DW.slice(26)]), front: G([...DW.slice(0, 5), ...FACE, ...DW.slice(9, 19), ...HOLSTER, ...DW.slice(26)]) },
    });
    ANIM[NAME] = {
      head: { chars: "hHFfkebBS", rows: [0, 8], cols: [4, 26] }, eyes: { chars: "e", to: "f" }, top: [12, -7],
      gear: { chars: "mMH", rows: [19, 23], cols: [19, 28] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
    };
    // Spins the revolver round his finger, twice, catches it and lifts the hat brim with the barrel.
    const spin = (a) => ({ hide: "mM", vfx: [["arc", 20, 19, 4, a, a + 150, "#b8c0d0", 2], ["dots", BRASS, 20, 19]] });
    IDLE[NAME] = idleOf([
      { gear: [0, -1], ms: 180 },
      { ...spin(-90), ms: 80 }, { ...spin(60), ms: 80 }, { ...spin(210), ms: 80 },
      { ...spin(-90), ms: 80 }, { ...spin(60), ms: 80 }, { ...spin(210), ms: 90 },
      { gear: [0, -1], fx: [["star", 27, 17]], ms: 140 },
      { gear: [0, -1], ms: 260 },
      { head: [0, -1], ms: 300 },
      { head: [0, -1], blink: 1, ms: 130 },
      { head: [0, -1], ms: 260 },
    ]);
  }
  // ── The Brass Mercenary: a bounty hunter in a long trench coat, the collar up to his cheeks, glowing
  //    blue shades on a bare yellow head, a lever carbine on his shoulder and a revolver at his hip. ──
  {
    const NAME = "Brass Mercenary";
    const MERC = [
      "......................nn......",
      "............vvv.......mm......",
      "..........vvvvvvy.....mm......",
      "..........yyyyyyyy....mm......",
      ".........lyyyyyyyy....mo......",
      ".........llllllllyb...mo......",
      "..........yyyyyyybbbbbmo......",
      "........TT..yyyy...bBBmo......",
      "........TTTwwwwwwTTT..mo......",
      ".......TTTTwwwwwwTTTT.mo......",
      "......cTTTTwwwwwwTTTc.mo......",
      "......ccccTTwwwwTTccccmo......",
      "......cccccTwwwwTccccHHH......",
      "......aacckcwwwwckcccHHHH.....",
      "......aacccccwwccccc..ooo.....",
      "......aacckcCwwCkccc...ooo....",
      "......aaMcccCwwCcccc....oo....",
      "......aaMLLLLZZLLLLL..........",
      "......aaqqccCwwCcccc..........",
      "......HHqqccCwwCcccc..........",
      "......HHcqcCcwwcCccc..........",
      "......ccccCcwwwwcCccc.........",
      "......ccccCcwwwwcCccc.........",
      ".....cccccCwww.wwCcccc........",
      ".....ccccCcwww.wwcCccc........",
      ".....ccccCcwww.wwcCccc........",
      ".....cccCcc.ww.ww.cCccc.......",
      ".....ccCccc.ww.ww.ccCcc.......",
      ".....CCCCC..ww.ww..CCCC.......",
      "...........ddd.ddd............",
      "...........ddd.ddd............",
      "...........ddd.ddd............",
      "...........ddd.ddd............",
      "...........BBB.BBB............",
      "..........BBBB.BBBB...........",
      "..........BBBB.BBBB...........",
    ];
    // The gun and the hand on it leave; the coat edge closes where they were, and the muzzles of the
    // slung gun show over the far shoulder.
    const BAREM = MERC.map((r, i) => {
      let s = r.slice(0, 20) + r.slice(20).replace(/[mnHo]/g, ".");
      if (i >= 12 && i <= 13) s = s.slice(0, 21) + "c" + s.slice(22);
      if (i === 5) s = s.slice(0, 8) + "n" + s.slice(9);
      if (i === 6) s = s.slice(0, 8) + "m" + s.slice(9);
      if (i === 7) s = s.slice(0, 7) + "m" + s.slice(8);
      return s;
    });
    // The head turned three-quarters to you: both lenses of the shades, the beak foreshortened.
    const FACEM = [...BAREM.slice(0, 4), "..........yyyyyyyy............", "..........lllyllllbb..........", "..........yyyyyyybbB..........", "........TT..yyyybB..TT........"];
    WARRIORS.push({
      name: NAME, species: "Greater yellow-headed vulture", waist: 21, era: 4,
      regions: {
        y: { ramp: "yHead", tone: 2 }, v: "ink", l: "shade", D: flat("#16283c"), b: "snowH", B: "leather", k: flat("#141218"),
        c: "tan", T: "tanC", C: { ramp: "tan", tone: 0 }, a: "tanC", w: "ink", L: flat("#2a2620"), Z: "gun",
        H: "leather", o: "walnut", m: "gun", n: flat("#141218"), M: "walnut", q: { ramp: "leather", tone: 0 }, d: "slate",
      },
      marks: [],
      glints: [],
      rows: G(MERC),
      // His other views: "bare" with the carbine slung on his back (its muzzle over the far shoulder),
      // "front" turned three-quarters to you.
      views: { bare: G(BAREM), front: G([...FACEM, ...BAREM.slice(8)]) },
    });
    ANIM[NAME] = {
      head: { chars: "yvlDbB", rows: [0, 7], cols: [9, 21] }, eyes: { chars: "l", to: "D" }, top: [12, -7],
      gear: { chars: "mnHo", rows: [0, 19], cols: [20, 25] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
    };
    // His idle (the lever worked, the revolver spun) is in merc.js, beside his other clips.
  }
  // ── The Riot Grenadier: a red mohawk on a white head, a studded leather jacket, grenades on the belt,
  //    torn jeans and a drum launcher held at the hip. ──
  {
    const NAME = "Riot Grenadier";
    const PUNK = [
      "..........R.R.R.R.R...........",
      "..........RRRRRRRRR...........",
      ".........wRRRRRRRRw...........",
      "........wwwwwwwwwww...........",
      "........wwwwwoookeoo..........",
      "........wwwwwwooooobbbb.......",
      "........wwwwwwwoooobbbbB......",
      ".........wwwwwwwwwbB..........",
      "..........wwwwwww.............",
      ".......jjjJwwwwwJjjj..........",
      "......jZjjjJwwwJjjjjZj........",
      ".....jjjjjjjJwJjjjjjjj........",
      ".....jjjjjjjjJjjjjjjjj........",
      ".....aajjjjjjJjjjjjjaa........",
      ".....aajjjjjjJjjjjjjjaa.......",
      ".....aajjjjDDDDjjjjmmmmmmmmmmN",
      ".....aajjjDDZZDDjmmmmmmmmmmmmN",
      ".....aaOOODDZZDDmmmmmmmmmmmmmN",
      ".....HHOOODDDDDDjHHjjjjHHO....",
      "......HOO.jDDDDjjjjjjjj.OO....",
      ".......jjjjjjjjjjjjjj.........",
      ".......LgLgLZZLgLgL...........",
      ".......ggdddddddgg............",
      ".......dddddddddd.............",
      ".......ddddd.dddd.............",
      ".......ddWdd.ddWdd............",
      ".......ddWdd.ddWdd............",
      ".......ddddd.ddddd............",
      ".......ddddd.ddddd............",
      ".......ddddd.ddddd............",
      ".......ddddd.ddddd............",
      ".......BBBBB.BBBBB............",
      ".......BKBKB.BKBKB............",
      ".......BBBBB.BBBBB............",
      "......BBBBBB.BBBBBB...........",
      "......BBBBBB.BBBBBB...........",
    ];
    // The launcher and the hands on it leave; both arms hang, and the muzzle shows over his far shoulder.
    const PUNKB = [
      "..........R.R.R.R.R...........",
      "..........RRRRRRRRR...........",
      ".........wRRRRRRRRw...........",
      "........wwwwwwwwwww...........",
      "........wwwwwoookeoo..........",
      "........wwwwwwooooobbbb.......",
      "........wwwwwwwoooobbbbB......",
      "....N....wwwwwwwwwbB..........",
      ".....m....wwwwwww.............",
      "......mjjjJwwwwwJjjj..........",
      "......jZjjjJwwwJjjjjZj........",
      ".....jjjjjjjJwJjjjjjjj........",
      ".....jjjjjjjjJjjjjjjjj........",
      ".....aajjjjjjJjjjjjjaa........",
      ".....aajjjjjjJjjjjjjaa........",
      ".....aajjjjjjJjjjjjjaa........",
      ".....aajjjjjjJjjjjjjaa........",
      ".....aajjjjjjJjjjjjjaa........",
      ".....HHjjjjjjJjjjjjjHH........",
      ".....HHjjjjjjjjjjjjjHH........",
      ".......jjjjjjjjjjjjjj.........",
      ".......LgLgLZZLgLgL...........",
      ".......ggdddddddgg............",
      ".......dddddddddd.............",
      ".......ddddd.dddd.............",
      ".......ddWdd.ddWdd............",
      ".......ddWdd.ddWdd............",
      ".......ddddd.ddddd............",
      ".......ddddd.ddddd............",
      ".......ddddd.ddddd............",
      ".......ddddd.ddddd............",
      ".......BBBBB.BBBBB............",
      ".......BKBKB.BKBKB............",
      ".......BBBBB.BBBBB............",
      "......BBBBBB.BBBBBB...........",
      "......BBBBBB.BBBBBB...........",
    ];
    // The head turned three-quarters to you: both eyes in their orange skin, the beak foreshortened.
    const PFACE = [
      "........wwwwwwwwwww...........",
      "........wwookeookeow..........",
      "........wwwooobbbooww.........",
      "........wwwwwobbBoww..........",
      ".........wwwwwbBwww...........",
    ];
    WARRIORS.push({
      name: NAME, species: "Palm-nut vulture", waist: 20, era: 4,
      regions: {
        R: "red", w: "whiteH", o: "orange", k: flat("#141218"), e: flat("#e8a030"), b: "buff", B: "blackD",
        j: "black", J: { ramp: "black", tone: 3 }, Z: "brassR", a: "black", H: "walnut", O: "walnut", D: "silver", m: "gun",
        n: flat("#141218"), N: { ramp: "gun", tone: 0 }, L: "walnut", g: "moss", d: "denim", W: "whiteH", K: flat("#8a8a96"),
      },
      marks: [],
      glints: [[12, 1]],
      rows: G(PUNK),
      // His other views: "bare" with the launcher slung on his back (its muzzle over the far shoulder)
      // and both arms free, "front" turned three-quarters to you.
      views: { bare: G(PUNKB), front: G([...PUNKB.slice(0, 3), ...PFACE, ...PUNKB.slice(8)]) },
    });
    ANIM[NAME] = {
      head: { chars: "Rwokeb", rows: [0, 8], cols: [7, 25] }, eyes: { chars: "e", to: "o" }, top: [12, -7],
      gear: { chars: "mNDOHZ", rows: [14, 20], cols: [5, 27] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
    };
    // His idle lives in punk.js, with the rest of his clips.
  }
  // ── The Gold Chain Kingpin: a red cap on backwards, gold-rimmed shades, a gold grill, a purple velvet
  //    coat with a fur collar, chains and a medallion, and a gold pistol in each hand. ──
  {
    const NAME = "Gold Chain Kingpin";
    const KING = [
      "..............................",
      "...........RRRRRR.............",
      "..........RRRRRRRR............",
      "......RRRRRRRRRRRR............",
      ".........ffffffffff...........",
      ".........ffffZSSSSZbb.........",
      ".........fffffffffbbbbb.......",
      "..........ZfffffffZZbbB.......",
      "..........fffffff....B........",
      "........FFFFFFFFFFF...........",
      "......ccFFFFFFFFFFFcc.........",
      ".....cccFFWZWWZWFFccc.........",
      ".....ccccZWWZZWWZccccaa.......",
      ".....ccccWZWWWWZWcccccaa......",
      ".....cccccWZZZZWccccaaPPPPPPPP",
      ".....ccccccWZMMZWcccaHHHQQQQQ.",
      ".....cccccccMMMMcccccHHH.Q....",
      ".....cccccccWMMWccccccVVQQ....",
      ".....ccccccccWWcccccccVV......",
      ".....caaaaaaaaaaaa.PPPPPPPP...",
      ".....cccccccccccccHHHQQQQQ....",
      ".....cccccccccccccHHH.Q.......",
      ".....LLLLLZZZLLLLLLVVQQ.......",
      "......dddddddddddddVV.........",
      "......dddddddddddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......KKKKKK..KKKKKK..........",
      ".....KKRRKKK..KKRRKKK.........",
      ".....KKKKKKK..KKKKKKK.........",
      ".....WWWWWWW..WWWWWWW.........",
    ];
    // The pistols leave his hands for his waistband (their gold and pearl grips show); both arms hang free.
    const KINGB = [
      "..............................",
      "...........RRRRRR.............",
      "..........RRRRRRRR............",
      "......RRRRRRRRRRRR............",
      ".........ffffffffff...........",
      ".........ffffZSSSSZbb.........",
      ".........fffffffffbbbbb.......",
      "..........ZfffffffZZbbB.......",
      "..........fffffff....B........",
      "........FFFFFFFFFFF...........",
      "....A.ccFFFFFFFFFFFccA........",
      "...AAcccFFWZWWZWFFcccAA.......",
      "...AAccccZWWZZWWZccccAA.......",
      "...AAccccWZWWWWZWccccAA.......",
      "...AAcccccWZZZZWcccccAA.......",
      "...AAccccccWZMMZWccccAA.......",
      "...AAcccccccMMMMcccccAA.......",
      "...AAcccccccWMMWcccccAA.......",
      "...AAccccccccWWccccccAA.......",
      "...AAccccccccccccccccAA.......",
      "...HHccPVccccccVPccccHH.......",
      "...HHccPVccccccVPccccHH.......",
      ".....LLLLLZZZLLLLLLLL.........",
      "......ddddddddddddd...........",
      "......dddddddddddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......dddddd..dddddd..........",
      "......KKKKKK..KKKKKK..........",
      ".....KKRRKKK..KKRRKKK.........",
      ".....KKKKKKK..KKKKKKK.........",
      ".....WWWWWWW..WWWWWWW.........",
    ];
    // The head turned three-quarters to you: both lenses of the shades, the beak and the gold grill under it.
    const KFACE = [
      ".........ffffffffff...........",
      ".........ZSSSZZZSSSZ..........",
      ".........ffffbbbfff...........",
      "..........ZffZBZff............",
      "...........fffBff.............",
    ];
    WARRIORS.push({
      name: NAME, species: "White-backed vulture", waist: 21, era: 4,
      regions: {
        R: "red", f: "slate", S: flat("#0e0e12"), Z: "goldB", b: "black", B: { ramp: "beak", tone: 0 },
        F: "whiteH", c: "velvet", a: "velvet", W: "shirt", M: "goldB", H: "leather", P: "goldB", Q: "gold", V: "whiteH",
        L: "black", d: "stone", K: "whiteH", A: "velvetArm",
      },
      marks: [],
      glints: [[15, 5, "S"], [24, 14, "P"], [21, 19, "P"], [13, 16, "M"]],
      rows: G(KING),
      // His other views: "bare" with both pistols tucked in his waistband and both arms free, "front"
      // turned three-quarters to you.
      views: { bare: G(KINGB), front: G([...KINGB.slice(0, 4), ...KFACE, ...KINGB.slice(9)]) },
    });
    ANIM[NAME] = {
      head: { chars: "RfSZbB", rows: [0, 8], cols: [5, 23] }, eyes: { chars: "S", to: "f" }, glow: { Z: "#fff1a8", P: "#fff1a8" }, top: [12, -7],
      gear: { chars: "PQVH", rows: [14, 23], cols: [18, 29] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
    };
    // Shows off: a gold grin, the medallion spins and flashes, then both pistols come up and a glint runs
    // down each one in turn.
    const SPIN = (c) => ({ recolor: { M: c } });
    IDLE[NAME] = idleOf([
      { head: [0, -1], recolor: { Z: "#fff6c8" }, fx: [["star", 19, 5]], ms: 220 },
      { head: [0, -1], ms: 200 },
      { ...SPIN("#a07a24"), ms: 90 },
      { ...SPIN("#fff0a0"), fx: [["star", 13, 14]], ms: 90 },
      { ...SPIN("#a07a24"), ms: 90 },
      { ...SPIN("#fff0a0"), fx: [["spark", 13, 14]], ms: 90 },
      { ...SPIN("#d8a838"), ms: 160 },
      { gear: [0, -1], ms: 140 },
      { gear: [0, -2], fx: [["star", 28, 12]], ms: 170 },
      { gear: [0, -2], fx: [["star", 25, 17]], ms: 170 },
      { gear: [0, -2], blink: 1, ms: 130 },
      { gear: [0, -1], ms: 160 },
    ]);
  }
}
