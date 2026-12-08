// Era V, the Techno age: four for whom the machine is the weapon. What binds them is a cold cyan light
// (an optic, a screen, an LED, a visor) and bright chrome somewhere on each. Each one's clips are in its own file.
{
  const CY = "#3ae0ff", CY2 = "#d2fbff", CYD = "#1a8aa8", MAG = "#ff4ad8", RED = "#ff4a5a";
  Object.assign(RAMPS, {
    // A drawn sleeve over the hoodie itself: its edge takes the neon trim, or it is lost on the coat.
    hoodieArm: ["#c03aa8", "#5a5a78", "#6e6e90", "#8484aa"],
    chrome:  ["#4a5262", "#7a8496", "#b0bacb", "#e4ecf6"],
    chromeD: ["#22262e", "#363c48", "#525a6a", "#727c8e"],
    carbon:  ["#16181e", "#22252e", "#30343f", "#444a58"],
    hoodie:  ["#16161e", "#22222e", "#30303f", "#44445a"],
    coverall:["#1c2434", "#2a3650", "#3e4c6c", "#56668a"],
    hivis:   ["#a04a10", "#d8701c", "#f49a30", "#ffc060"],
    hardhat: ["#a87a10", "#e0aa20", "#f8d040", "#fff08a"],
    flight:  ["#1e3236", "#2c4a4e", "#3e6468", "#5a8486"],
    visor:   ["#0e3a48", "#16607a", "#2a90b0", "#7ae8ff"],
    whiteT:  ["#a8a8b4", "#cacad2", "#e6e6ec", "#fafafc"],
    yHeadT:  ["#9a6a10", "#d09a28", "#f0c450", "#fae08a"],
  });
  const G = (lines) => lines.map((s) => (s.replace(/\.+$/, "").match(/(.)\1*/g) ?? []).map((m) => (m.length > 1 ? m.length : "") + m[0]).join(" "));

  // ── The Chrome Cyborg: half his skull is a chrome plate with a cyan optic, a reactor glows in his chest,
  //    his front arm is a chrome limb with an energy claw and his shins are pistons. ──
  {
    const NAME = "Chrome Cyborg";
    WARRIORS.push({
      name: NAME, species: "Indian vulture", waist: 21, era: 5,
      regions: {
        p: "chrome", r: flat("#f4f8fc"), s: "black", V: flat("#0c0e14"), E: flat(CY), b: "buff", B: { ramp: "buff", tone: 0 },
        c: "chromeD", C: "chrome", t: "carbon", a: "carbon", A: "chrome", J: "chromeD", K: "chrome", e: flat(CY),
        o: "chromeD", O: flat(CY), W: flat(CY2), h: "slate", L: "chromeD", d: "carbon", P: "chrome", F: "chromeD",
        R: "whiteT", T: { ramp: "carbon", tone: 3 }, X: "chrome", G: "chrome", Q: "chromeD", Y: "chrome",
      },
      marks: [],
      glints: [[12, 2], [21, 12]],
      rows: G([
        ".........e....................",
        ".........c.pppppp.............",
        ".........pppppppppss..........",
        "........ppprppppssoooo........",
        "........pppppppsssoEEo........",
        "........pprpppsssssoobbb......",
        "........ppppssssssssbbbbbB....",
        ".........ppssssssss....bB.....",
        "..........ccssscs.............",
        ".......RR.RRRRRR.RR...........",
        "....XXXRRRRRRRRRRRRAAAA.......",
        "....XXXtCCCCCCCCCtAAAAAA......",
        "....XXatCCCoooCCCtAAAAAA......",
        ".....aatCCoOWOoCCtAAAA........",
        ".....aatCCoOOOoCCtAAAAKKKKKK..",
        ".....aatCCCoooCCCtJJJKeKeKKKe.",
        ".....JJttCCCCCCCtt.AKKKKKKKK..",
        ".....XX..QQQQQQQ..............",
        ".....XX..GGGGGGG..............",
        ".....XX.tQQQQQQQt.............",
        ".....hh.tLLLeLLLt.............",
        ".....hh.YYYYYYYYY.............",
        ".......ddddddddddd............",
        ".......dddYY.dddYY............",
        ".......dddYY.dddYY............",
        ".......dddYY.dddYY............",
        "........dddd..dddd............",
        "........JJJJ..JJJJ............",
        ".........PeP...PeP............",
        ".........PeP...PeP............",
        ".........PeP...PeP............",
        ".........PeP...PeP............",
        ".........PPP...PPP............",
        "........FFFF..FFFF............",
        ".......FFFFFF.FFFFFF..........",
        "......FF.FFFF.F.FFFF..........",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "prsVEbBce", rows: [0, 8], cols: [8, 25] }, eyes: { chars: "E", to: "V" }, glow: { E: CY2, O: "#ffffff", e: CY2 }, top: [13, -7],
      gear: { chars: "AJKe", rows: [10, 17], cols: [17, 29] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
    };
    // Boots up: the optic sweeps a scan line forward, the reactor pulses, then the arm cannon lifts,
    // its vents charge one by one and it vents the charge as a cyan ring.
    const CORE = (o, w) => ({ recolor: { O: o, W: w } });
    IDLE[NAME] = idleOf([
      { recolor: { E: CY2 }, ms: 120 },
      { recolor: { E: CY2 }, head: [1, 0], vfx: [["trail", 21, 4, 29, 1, CY]], ms: 140 },
      { recolor: { E: CY2 }, head: [1, 0], vfx: [["trail", 21, 4, 29, 5, CY]], ms: 140 },
      { recolor: { E: CY2 }, head: [1, 0], vfx: [["trail", 21, 4, 29, 9, CY]], ms: 140 },
      { head: [1, 0], ms: 260 },
      { ...CORE(CYD, CY), ms: 110 },
      { ...CORE(CY2, "#ffffff"), vfx: [["ring", 12, 13, 4, 4, CY, true]], ms: 130 },
      { ...CORE(CYD, CY), ms: 110 },
      { ...CORE(CY2, "#ffffff"), vfx: [["ring", 12, 13, 6, 6, CYD, true]], ms: 130 },
      { gear: [0, -1], ms: 130 },
      { gear: [0, -1], recolor: { e: CYD }, ms: 110 },
      { gear: [0, -1], recolor: { e: CY2 }, glow: 1, ms: 110 },
      { gear: [0, -1], recolor: { e: "#ffffff" }, glow: 1, vfx: [["ring", 29, 14, 1, 2, CY2, false]], ms: 90 },
      { gear: [0, -1], vfx: [["ring", 29, 14, 3, 4, CY, true]], ms: 90 },
      { gear: [0, -1], vfx: [["ring", 29, 14, 5, 6, CYD, true]], ms: 90 },
      { blink: 1, ms: 130 },
      { ms: 300 },
    ]);
  }

  // ── The Neon Hacker: a hood pulled up, a face lit by the code, glasses with a cyan lens, a deck in his
  //    hands and a hologram of scrolling code floating in front of the beak. ──
  {
    const NAME = "Neon Hacker";
    WARRIORS.push({
      name: NAME, species: "Slender-billed vulture", waist: 20, era: 5,
      regions: {
        h: "hoodie", m: flat(MAG), g: flat(CY), f: "slate", b: "iron", B: { ramp: "iron", tone: 0 }, c: flat(MAG),
        D: "carbon", e: flat(CY), u: "hoodie", a: "hoodie", H: "slate", U: { ramp: "hoodie", tone: 0 },
        k: flat(CYD), S: flat(CYD), l: flat(CY), s: flat("#123a46"), t: flat(CYD),
        j: "slate", x: "black", N: "whiteT", n: flat(MAG), K: flat("#3a3a48"),
      },
      lamp: { x: 25, y: 11, r: 12, c: CY },
      marks: [],
      glints: [[16, 4]],
      rows: G([
        "..............................",
        "..........hhhhh...............",
        "........hhhhhhhm..............",
        ".......hhhhhhhhhm.............",
        ".......hhhhhhhhhmgggg.........",
        ".......hhhhhhhhhmfffbb........",
        ".......hhhhhhhhmffffbbbbbb....",
        "......c.hhhhhhhmfff......B....",
        ".....c...hhhhhm........SSSSSSS",
        "....c..uuuuuuuuuu......SlllssS",
        "...DDDDuuuuuuuuumaa....SsllllS",
        "...DeDDuuuuuuuuumaaa...SllsssS",
        "...DDDDuuuuuuuuumaaaa..SssllsS",
        "...DeDDuuuuuuuuum.aaaa.SlllllS",
        "...DDDDuuuuuuuuum..aaaaSSSSSSS",
        "...DeDDuuuuuuuuum...aamHH.t...",
        "...DDDDuuuuuuuuum.kkkkkkkkkk..",
        "....xxuuuuuuuuuum.............",
        "......uuuuuuuuuum.............",
        "......UUUUUUUUUUU.............",
        ".......jjjjjjjjjj.............",
        ".......jjjjjj.jjjj............",
        ".......xxxxx..jjjj............",
        ".......jjmjj..jjjj............",
        ".......jjjjj..jjjj............",
        ".......jjjjj..jjjj............",
        ".......jjjjj..jjjj............",
        ".......jjjjj..jjjj............",
        ".......jjjjj..jjjj............",
        ".......jjjjj..jjjj............",
        ".......jjjjj..jjjj............",
        "........jjjj..jjjj............",
        ".......NNNNN..NNNNN...........",
        "......NNNKKNN.NNNKKNN.........",
        "......NNNNNNN.NNNNNNNN........",
        "......nnnnnnn.nnnnnnnn........",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "hmfgbB", rows: [0, 8], cols: [7, 26] }, eyes: { chars: "g", to: "f" }, glow: { g: CY2, l: CY2, k: CY }, top: [12, -7],
      gear: { chars: "aHk", rows: [10, 16], cols: [17, 27] },
      work: [{ ms: 300 }, { gear: [0, 1], ms: 120 }, { ms: 300 }],
    };
    // Types: the keys flicker and the code scrolls up the hologram; it glitches magenta, he leans in,
    // and it comes back green-lit cyan: access.
    const L1 = { l: CY, s: "#123a46" }, L2 = { l: "#123a46", s: CY }, KEY = (c) => ({ k: c });
    IDLE[NAME] = idleOf([
      { gear: [0, 1], recolor: { ...L1, ...KEY(CY) }, ms: 110 },
      { recolor: { ...L2, ...KEY(CYD) }, vfx: [["dots", CY, 25, 6, 27, 5]], ms: 110 },
      { gear: [0, 1], recolor: { ...L1, ...KEY(CY) }, vfx: [["dots", CY, 26, 4, 24, 5]], ms: 110 },
      { recolor: { ...L2, ...KEY(CYD) }, vfx: [["dots", CY2, 25, 2, 27, 3]], ms: 110 },
      { gear: [0, 1], recolor: { ...L1, ...KEY(CY) }, vfx: [["dots", CY, 26, 0, 24, 1]], ms: 110 },
      { recolor: { S: MAG, l: MAG, s: "#3a0e34" }, head: [1, 0], ms: 120 },
      { recolor: { S: "#3a0e34", l: MAG, s: MAG }, head: [1, 0], dx: 0, ms: 90 },
      { recolor: { S: MAG, l: MAG, s: "#3a0e34" }, head: [1, 0], ms: 120 },
      { head: [1, 0], recolor: { S: CY, l: CY2 }, vfx: [["ring", 26, 10, 5, 5, CY, true]], ms: 200 },
      { head: [1, 0], recolor: { S: CY, l: CY2, g: CY2 }, ms: 300 },
      { blink: 1, ms: 130 },
      { ms: 300 },
    ]);
  }

  // ── The Gear Engineer: a yellow hard hat with a headlamp and welding goggles, a hi-vis vest over a
  //    navy coverall, a tool belt with a cyan tester and a spanner as long as his leg. ──
  {
    const NAME = "Gear Engineer";
    WARRIORS.push({
      name: NAME, species: "White-rumped vulture", waist: 20, era: 5,
      regions: {
        Y: "hardhat", y: { ramp: "hardhat", tone: 1 }, G: "black", g: flat(CY), l: flat("#fff6d0"), f: "black",
        k: flat("#141218"), E: flat("#ffb040"), b: "bone", B: { ramp: "bone", tone: 0 }, R: "whiteT",
        c: "coverall", v: "hivis", s: flat("#e6edf4"), a: "coverall", H: "leather", W: "chrome", L: "leather",
        e: flat(CY), p: "leather", K: "black", T: "iron", n: "iron",
      },
      lamp: { x: 20, y: 3, r: 8, c: "#fff0c0" },
      marks: [],
      glints: [[13, 1], [21, 10]],
      rows: G([
        "..............................",
        "...........YYYYYY.............",
        ".........YYYYYYYYYY...........",
        "........YYYYGgGgGYYl..........",
        "......yyyyyyyyyyyyyyyy........",
        ".........fffffkEkfbbb.........",
        ".........ffffffffbbbbbB.......",
        "..........ffffffff...bB.......",
        "........RRRRRRRRRRR...........",
        ".......ccvvvvvvvvvca.WW.WW....",
        "......ccvvvvccvvvvaa.WW.WW....",
        "......ccvvvvccvvvvaa.WWWWW....",
        "......ccssssccssssaa..WWW.....",
        "......ccvvvvccvvvvaaHHHH......",
        "......ccvvvvccvvvvc.HHHH......",
        "......ccvvvvccvvvvc..WW.......",
        "......ccssssccssssc..WW.......",
        "......ccvvvvccvvvvc..WW.......",
        "......HHvvvvccvvvvc..WW.......",
        "......HHLLLLLLLeLLL..WW.......",
        ".......ppp.ccccccc...WW.......",
        ".......ppp.ccccccc...WW.......",
        ".......cccccccccccc..WW.......",
        ".......ccccc..ccccc..WW.......",
        ".......ccccc..ccccc.WWWW......",
        ".......ccccc..ccccc.WW.WW.....",
        ".......nnnnn..nnnnn..WWW......",
        ".......nnnnn..nnnnn...........",
        ".......ccccc..ccccc...........",
        ".......ccccc..ccccc...........",
        ".......ccccc..ccccc...........",
        ".......ccccc..ccccc...........",
        ".......KKKKK..KKKKK...........",
        ".......KKKKKK.KKKKKK..........",
        ".......KKKKKT.KKKKKT..........",
        "......KKKKKKT.KKKKKKT.........",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "YyGglfkEbB", rows: [0, 7], cols: [7, 23] }, eyes: { chars: "E", to: "f" }, glow: { g: CY2, e: CY2, l: "#ffffff" }, top: [12, -7],
      gear: { chars: "WH", rows: [9, 26], cols: [18, 24] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
    };
    // Pulls the goggles down, swings the spanner onto a bolt nobody else can see and the sparks fly;
    // goggles up, the tester on his belt blinks green-cyan: fixed.
    const DOWN = { moves: [{ chars: "Gg", rows: [3, 3], cols: [12, 18], dy: 2, to: "Y" }] };
    IDLE[NAME] = idleOf([
      { ...DOWN, ms: 200 },
      { ...DOWN, gear: [0, -2], ms: 150 },
      { ...DOWN, gear: [0, 1], fx: [["spark", 22, 26]], vfx: [["burst", 22, 26, 3, "#ffd25a"]], ms: 110 },
      { ...DOWN, gear: [0, 1], vfx: [["dots", "#ffd25a", 24, 25, 25, 27, 19, 26, 23, 29, 26, 24]], ms: 100 },
      { ...DOWN, gear: [0, -2], ms: 150 },
      { ...DOWN, gear: [0, 1], fx: [["spark", 22, 26]], vfx: [["burst", 22, 26, 4, "#ffd25a"]], ms: 110 },
      { ...DOWN, vfx: [["dots", "#ff9a3a", 25, 26, 26, 29, 18, 27, 21, 30]], ms: 140 },
      { ms: 200 },
      { recolor: { e: "#ffffff" }, glow: 1, ms: 120 },
      { ms: 120 },
      { recolor: { e: "#ffffff" }, glow: 1, ms: 120 },
      { head: [0, -1], ms: 300 },
    ]);
  }

  // ── The Drone Pilot: a white flight helmet with a cyan visor, a teal flight suit and harness, a
  //    controller in his hands and his quadcopter hovering at his shoulder. ──
  {
    const NAME = "Drone Pilot";
    WARRIORS.push({
      name: NAME, species: "Lesser yellow-headed vulture", waist: 20, era: 5,
      regions: {
        h: "whiteT", V: "visor", y: "yHeadT", b: "buff", B: { ramp: "buff", tone: 0 }, j: "flight", s: "black",
        P: flat(RED), a: "flight", H: "black", C: "carbon", k: "chrome", e: flat(CY), A: "chromeD", p: { ramp: "flight", tone: 0 },
        K: "black", Q: "carbon", q: flat("#9aa4b0"), O: flat(CY), v: "carbon", w: "chromeD", n: "carbon", T: "iron", L: "chrome", m: flat(RED),
      },
      marks: [],
      glints: [[17, 4]],
      rows: G([
        ".....................qqqq.qqqq",
        "...........hhhhhh.....Q....Q..",
        "..........hhhhhhhh...mQQQeQQQ.",
        ".........hhhhhhhhhh...QQQQQQ..",
        ".........hhhhhVVVVVV....O.....",
        ".........hhhhyVVVVVVbb........",
        ".........hhhyyyyyyybbbbB......",
        "..........hyyyyyy...bB........",
        "..........yyyyyy..............",
        "........jjjjjjjjjj............",
        "......jjjvvvvvvvvjaa..........",
        ".....jjjjvsvvvvsvjaaa.....A...",
        ".....ajjjvsvvvvsvjaaaa....A...",
        ".....ajjjvvPPvvvvj.aaa....A...",
        ".....ajjjvvPPvvvvj..aaHCCCCCH.",
        ".....ajjjvvvvvvvvj....HCkekCH.",
        ".....ajjjvwwvvwwvj.....CCCCC..",
        ".....ajjjvwwvvwwvj............",
        ".....ajjjvvvvvvvvj............",
        ".....HHjjjjjjjjjjj............",
        "......sssssssLssss............",
        ".......jjjjj.jjjjj............",
        ".......jjjjj.jjjjj............",
        ".......jpjjj.jjjpj............",
        ".......jpjjj.jjjpj............",
        ".......jjjjj.jjjjj............",
        ".......nnnnn.nnnnn............",
        ".......nnnnn.nnnnn............",
        ".......jjjjj.jjjjj............",
        ".......jjjjj.jjjjj............",
        ".......KKKKK.KKKKK............",
        ".......KKKKK.KKKKK............",
        ".......KKKKK.KKKKK............",
        "......KKKKKK.KKKKKK...........",
        "......KKKKKK.KKKKKK...........",
        "......TTTTTT.TTTTTT...........",
      ]),
    });
    ANIM[NAME] = {
      head: { chars: "hVybB", rows: [0, 8], cols: [8, 23] }, eyes: { chars: "V", to: "h" }, glow: { O: CY2, e: CY2 }, top: [12, -7],
      gear: { chars: "qQeOm", rows: [0, 4], cols: [20, 29] },
      work: [{ ms: 300 }, { gear: [0, -1], ms: 140 }, { ms: 300 }],
    };
    // The rotors blur, the drone drops off his shoulder, swings out in front of him and back, scans the
    // ground with a cyan beam, and settles; he follows it with his visor. Its red tail light blinks.
    const SPIN = (n) => ({ recolor: { q: n % 2 ? "#5a6472" : "#c8d0da" } });
    IDLE[NAME] = idleOf([
      { ...SPIN(0), ms: 80 }, { ...SPIN(1), gear: [1, 1], ms: 80 },
      { ...SPIN(0), gear: [2, 2], head: [0, 1], ms: 80 }, { ...SPIN(1), gear: [2, 4], head: [0, 1], ms: 80 },
      { ...SPIN(0), gear: [1, 5], head: [0, 1], ms: 80 }, { ...SPIN(1), gear: [2, 4], head: [0, 1], ms: 80 },
      { ...SPIN(0), gear: [0, 4], ms: 80 }, { ...SPIN(1), gear: [0, 2], ms: 80 },
      { ...SPIN(0), gear: [0, 2], vfx: [["trail", 24, 7, 26, 35, CY]], ms: 90 },
      { ...SPIN(1), gear: [0, 2], vfx: [["trail", 24, 7, 22, 35, CY], ["trail", 24, 7, 29, 35, CY]], recolor: { q: "#5a6472", e: RED }, ms: 90 },
      { ...SPIN(0), gear: [0, 2], vfx: [["trail", 24, 7, 26, 35, CY]], ms: 90 },
      { ...SPIN(1), gear: [1, 1], ms: 80 },
      { ...SPIN(0), ms: 80 }, { ...SPIN(1), ms: 80 },
      { blink: 1, ms: 130 },
      { ms: 300 },
    ]);
  }
}
