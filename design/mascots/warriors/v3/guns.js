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
    WARRIORS.push({
      name: NAME, species: "White-headed vulture", waist: 21, era: 4,
      regions: {
        h: "suit", B: "red", w: "whiteH", k: flat("#141218"), y: flat("#c8822a"), c: "cereB", b: "pinkB",
        G: "walnut", E: flat(EMBER), u: "suit", L: { ramp: "suit", tone: 0 }, Q: "shirt", U: flat("#7c7c9a"), W: "shirt", r: "red", a: "suit",
        o: "walnut", m: "gun", M: "gun", n: { ramp: "gun", tone: 0 }, H: "whiteH", D: "silver", Z: "brassR", F: "shirt", f: "suit",
      },
      marks: [],
      glints: [[13, 1]],
      rows: G([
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
      ]),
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
    WARRIORS.push({
      name: NAME, species: "Rueppell's vulture", waist: 20, era: 4,
      regions: {
        h: "leather", H: "walnut", F: { ramp: "legsG", tone: 0 }, f: "legsG", k: flat("#141218"), e: flat("#e8a030"), b: "buff", B: { ramp: "beak", tone: 1 },
        R: "red", p: "rope", s: "snowH", q: "red", L: "walnut", Z: "brassR", d: "denim", m: "gun", M: "walnut",
      },
      marks: [],
      glints: [[13, 1]],
      rows: G([
        "..............................",
        "............hhhhh.............",
        "...........hhhhhhh............",
        ".....h.....HHHHHHH.....h......",
        ".....hhhhhhhhhhhhhhhhhhh......",
        "........FFFFFFFFFFFF..........",
        ".........fffffkekfbbb.........",
        ".........ffffffffbbbbbB.......",
        "..........ffffffff...bB.......",
        "..........RRRRRRR.............",
        ".........RRRRRRRRR............",
        "........ppppRRRpppp...........",
        ".......ppppppRpppppp..........",
        "......ppppppppppppppp.........",
        "......sssssssssssssss.........",
        ".....qqqqqqqqqqqqqqqqq........",
        ".....sssssssssssssssss........",
        "....pppppppppppppppppp........",
        "...pppppppppppppppppp.........",
        "...ppppppppppppppp..HHmmmmmmm.",
        "...sssssssssssssss...HHmmm....",
        "...p.ppppppppppp.p....MM......",
        "......LZpppppppZL.....M.......",
        "........dd.ppp.ddd............",
        "........dddd.pdddd............",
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
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "hHFfkebB", rows: [0, 8], cols: [4, 26] }, eyes: { chars: "e", to: "f" }, top: [12, -7],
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
  // ── The Brass Mercenary: a bounty hunter in a long duster, goggles up on a bare yellow head, a red
  //    scarf, a bandolier of brass shells and a double-barrel resting on his shoulder. ──
  {
    const NAME = "Brass Mercenary";
    WARRIORS.push({
      name: NAME, species: "Greater yellow-headed vulture", waist: 21, era: 4,
      regions: {
        y: "yHead", v: "slate", S: flat("#2a2226"), Z: "brassR", l: flat("#5a8aa0"), k: flat("#141218"), e: flat("#d83a2a"), b: "snowH", B: "leather",
        R: "red", c: "yak", C: { ramp: "yak", tone: 0 }, L: "walnut", a: "yak", H: "walnut", o: "walnut", m: "gun", n: flat("#141218"),
        d: "slate",
      },
      marks: [],
      glints: [[13, 2], [16, 2]],
      rows: G([
        "......................nn......",
        "...........vvvvvv.....mm......",
        "..........vvvvvvvv....mm......",
        ".........SZllZZllZS...mm......",
        ".........yyyyyyyyyy...mm......",
        ".........yyyykekyyybb.mm......",
        ".........yyyyyyyyybbbbmm......",
        "..........yyyyyyy..bB.mm......",
        "..........RRRRRRR.....mm......",
        "........RRRRRRRRRR....mm......",
        "......RRccccccccccccc.mm......",
        "......Rcccccccccccccccmm......",
        "......cLccccccCcccccccmm......",
        "......ccZLcccCcccccccHHm......",
        "......cccLZccCccccccccHHH.....",
        "......ccccZLcCccccccccooo.....",
        ".....aacccLZCccccccccooo......",
        ".....aacccCZLccccccccoo.......",
        ".....aaccccCZLcccccccoo.......",
        ".....aaccccCcZLcccccco........",
        ".....HHccccCccZLcccc..........",
        ".....HcccccCcccZLccc..........",
        ".....LLLLLLLZZLLLLLL..........",
        ".....cccccCcc.ccccccc.........",
        ".....ccccccdd.ddccccc.........",
        "....cccccccdd.ddcccccc........",
        "....cccccc.dd.dd.ccccc........",
        "...ccccccc.dd.dd.cccccc.......",
        "...cccccc..dd.dd..ccccc.......",
        "...c.ccc.c.dd.dd.c.ccc.c......",
        "...........dd.dd..............",
        "...........dd.dd..............",
        "...........dd.dd..............",
        "..........BBB.BBB.............",
        ".........BBBB.BBBB............",
        ".........BBBB.BBBB............",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "yvSZlkebB", rows: [0, 7], cols: [8, 21] }, eyes: { chars: "e", to: "y" }, top: [12, -7],
      gear: { chars: "mnHo", rows: [0, 19], cols: [20, 25] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
    };
    // Breaks the double-barrel open: two spent shells jump out over his shoulder and fall; he loads,
    // snaps it shut, and looks down the road.
    const shell = (x, y, c = BRASS) => ["dots", c, x, y, x, y + 1];
    IDLE[NAME] = idleOf([
      { gear: [0, 1], ms: 200 },
      { gear: [0, 2], vfx: [shell(21, 11), shell(23, 11)], ms: 110 },
      { gear: [0, 2], vfx: [shell(19, 7), shell(24, 8)], ms: 110 },
      { gear: [0, 2], vfx: [shell(17, 6, BRASS2), shell(26, 7, BRASS2)], ms: 120 },
      { gear: [0, 2], vfx: [shell(16, 9), shell(27, 10)], ms: 120 },
      { gear: [0, 2], vfx: [shell(15, 14), shell(28, 15)], ms: 130 },
      { gear: [0, 2], head: [0, 1], vfx: [["dots", BRASS, 14, 33, 15, 33, 28, 33, 29, 33]], ms: 340 },
      { gear: [0, 2], head: [0, 1], blink: 1, ms: 130 },
      { fx: [["spark", 22, 11]], ms: 110 },
      { head: [1, 0], ms: 420 },
    ]);
  }
  // ── The Riot Grenadier: a red mohawk on a white head, a studded leather jacket, grenades on the belt,
  //    torn jeans and a drum launcher held at the hip. ──
  {
    const NAME = "Riot Grenadier";
    WARRIORS.push({
      name: NAME, species: "Palm-nut vulture", waist: 20, era: 4,
      regions: {
        R: "red", w: "whiteH", o: "orange", k: flat("#141218"), e: flat("#e8a030"), b: "buff", B: "blackD",
        j: "black", J: { ramp: "black", tone: 3 }, Z: "brassR", a: "black", H: "walnut", O: "walnut", D: "silver", m: "gun",
        n: flat("#141218"), N: { ramp: "gun", tone: 0 }, L: "walnut", g: "moss", d: "denim", W: "whiteH", K: flat("#8a8a96"),
      },
      marks: [],
      glints: [[12, 1]],
      rows: G([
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
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "Rwokeb", rows: [0, 8], cols: [7, 25] }, eyes: { chars: "e", to: "o" }, top: [12, -7],
      gear: { chars: "mNDOHZ", rows: [14, 20], cols: [5, 27] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
    };
    // Pops a grenade off his belt and tosses it straight up; his head follows it out of the tile and
    // back, and he catches it without looking.
    const nade = (x, y) => [["dots", "#425a2e", x, y, x + 1, y, x, y + 1, x + 1, y + 1], ["dots", "#7a9a50", x, y], ["dots", BRASS, x + 1, y - 1]];
    const OFF = { drop: { chars: "g", rows: [21, 21], cols: [17, 17], to: "L" } };
    IDLE[NAME] = idleOf([
      { gear: [0, 1], ms: 160 },
      { ...OFF, vfx: nade(22, 18), ms: 100 },
      { ...OFF, head: [0, -1], vfx: nade(22, 9), ms: 100 },
      { ...OFF, head: [0, -1], vfx: nade(22, 1), ms: 120 },
      { ...OFF, head: [1, -1], vfx: nade(23, -4), ms: 160 },
      { ...OFF, head: [1, -1], vfx: nade(23, -6), ms: 200 },
      { ...OFF, head: [1, -1], vfx: nade(23, -4), ms: 160 },
      { ...OFF, head: [0, -1], vfx: nade(22, 2), ms: 110 },
      { ...OFF, vfx: nade(22, 11), ms: 100 },
      { gear: [0, 1], vfx: nade(22, 18), ms: 120 },
      { blink: 1, ms: 130 },
      { ms: 300 },
    ]);
  }
  // ── The Gold Chain Kingpin: a red cap on backwards, gold-rimmed shades, a gold grill, a purple velvet
  //    coat with a fur collar, chains and a medallion, and a gold pistol in each hand. ──
  {
    const NAME = "Gold Chain Kingpin";
    WARRIORS.push({
      name: NAME, species: "White-backed vulture", waist: 21, era: 4,
      regions: {
        R: "red", f: "slate", S: flat("#0e0e12"), Z: "goldB", b: "black", B: { ramp: "beak", tone: 0 },
        F: "whiteH", c: "velvet", a: "velvet", W: "shirt", M: "goldB", H: "leather", P: "goldB", Q: "gold", V: "whiteH",
        L: "black", d: "stone", K: "whiteH",
      },
      marks: [],
      glints: [[15, 5], [24, 14], [21, 19], [13, 16]],
      rows: G([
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
      ]),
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
