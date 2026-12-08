const K = "#15141a"; // outline: Zeca's, one step above the island's black

// Ramps dark -> light, four whole steps; metal runs wide and cool, cloth narrow and warm.
const RAMPS = {
  iron:   ["#2a2d37", "#4a505e", "#767e90", "#b4bccb"],
  ironD:  ["#22242c", "#363a45", "#525867", "#767e8f"],
  cloak:  ["#221a28", "#35293e", "#4c3c57", "#67536f"],
  lining: ["#3e1219", "#5e1c24", "#80292f", "#a33a3c"],
  gold:   ["#6b4a1e", "#9c7430", "#d0a64a", "#f2d98a"],
  steel:  ["#4a5260", "#7d8796", "#bcc6d2", "#eef3f7"],
  leather:["#3a2418", "#5a3a26", "#7e5636", "#a87a50"],
  ash:    ["#8c8c96", "#b4b4bc", "#d4d4da", "#eeeef2"],
  rust:   ["#3e1c15", "#682b1c", "#904228", "#b8623a"],
  rustD:  ["#2c1410", "#4a2016", "#66321f", "#84462c"],
  cream:  ["#8a5a30", "#c98d50", "#e8bb86", "#fae4c0"],
  bone:   ["#6b6250", "#a39a80", "#d4ccb2", "#f2ecdc"],
  flesh:  ["#5e1618", "#9a2a28", "#c8463a", "#ea7a60"],
  moss:   ["#1d2620", "#2c3a2f", "#425440", "#617559"],
  wine:   ["#3a1016", "#5e1a22", "#862a30", "#b04a48"],
  robe:   ["#76768a", "#a8a8b8", "#d2d2dc", "#f2f2f6"],
  plum:   ["#2e2436", "#4a3a58", "#6c5a7c", "#9682a6"],
  orange: ["#8a3a10", "#d0601e", "#f0902e", "#fcc860"],
  wood:   ["#3a2614", "#5e4024", "#86603a", "#ab8456"],
  black:  ["#1e1d24", "#2b2a33", "#3b3a46", "#55545f"],
  blackD: ["#1a1920", "#24232b", "#302f39", "#45444f"],
  comb:   ["#4a1820", "#6e2430", "#94343c", "#b85058"],
  condor: ["#3a272e", "#5a3e48", "#7c5a64", "#a07c84"],
  night:  ["#161c44", "#223066", "#33458e", "#4e68bc"],
  indigo: ["#1c1c48", "#2c2e6a", "#3e4290", "#5a5eb8"],
  nightD: ["#0e1230", "#171e48", "#222c66", "#33428a"],
  silver: ["#5a6478", "#8a96ac", "#c4cede", "#eef3fa"],
  lilac:  ["#4a5078", "#6a74a0", "#9aa3c8", "#c4cae4"],
  cinere: ["#241e1a", "#3e332c", "#5a4a40", "#7a6a5e"],
  beak:   ["#1a1614", "#2a2522", "#3e3632", "#5a504a"],
  stone:  ["#34343c", "#55555e", "#7a7a84", "#a4a4ae"],
  vamb:   ["#34343c", "#8a8a94", "#a4a4ae", "#c8c8d0"], // a drawn stone arm: lighter than the gauntlet so it reads over a black chest
  copper: ["#5a2c14", "#8a4a22", "#b86a34", "#e0985a"],
  cHead:  ["#a8402e", "#c65a3c", "#e8894a", "#efa27a"],
  pBeak:  ["#9a8a6a", "#c4b08a", "#e2d0aa", "#f5ead2"],
  legsG:  ["#45454c", "#64646c", "#86868e", "#a8a8b0"],
  snowH:  ["#bfb498", "#d8d0b4", "#efe6c8", "#faf8f2"],
  iceSkin:["#5a7090", "#7890b0", "#a8c0e0", "#cadcf0"],
  buff:   ["#8a7050", "#ab9068", "#cdb58e", "#e6d4b0"],
  yak:    ["#2e2218", "#4a3626", "#6a5038", "#8a6c4c"],
  slate:  ["#2e3440", "#485060", "#6a7486", "#909aac"],
  rope:   ["#6a5430", "#8a7040", "#b0945a", "#d0b47a"],
  bronze: ["#3a2c14", "#6a5226", "#9a7a3a", "#c8a65a"],
  griffon:["#4a3420", "#6e4e30", "#967048", "#bc9466"],
};
const flat = (c) => ({ c });
const GLINT = "#f6f8fb";

const WARRIORS = [
  {
    name: "Carrion Knight", species: "Black vulture", waist: 21,
    regions: {
      h: "iron", v: "iron", y: flat("#ffb347"), k: flat("#15141a"), r: "ash", c: "cloak", w: "lining", p: "iron", a: "ironD",
      m: "iron", M: "ironD", g: "gold", q: "leather", s: "steel", b: "leather", t: "iron", l: "ironD", L: "blackD", n: "iron", f: "iron",
    },
    marks: [[4, 23, 2, 33, "w"], [12, 14, 12, 15, "t"], [8, 26, 8, 33, "L"]],
    glints: [[11, 2], [12, 2], [10, 3], [18, 13], [19, 13], [6, 13], [20, 6]],
    rows: [
      "", "12. 4h", "10. 8h", "9. 10h", "8. 12h", "8. 9h 5v", "8. 6h 9v", "8. 5h k 2y k 7v", "8. 5h 11v",
      "8. 6h 5v 3. 2v", "9. 6h 3v 5. v", "6. 13r", "4. c 15r",
      "3. 2c 5p 6a 6p", "3. c 6p 6a 7p", "3. c 6p 6a 7p", "3. 2c 4p 5a 2g a 5p",
      "3. 3c 2M 6a 2q 2a 3m", "3. 3c 3M 5a 2q 2a 3m", "3. 3c 3a 5m 2q 4m", "3. 3c 3a 12g",
      "3. 4c 7b 2s 4b c", "3. 4c 7t 2s 4t c", "3. 4c 7t 2s 4t c", "2. 5c 6t c 2s 4t 2c",
      "2. 6c 4l 2c 2s 4l 2c", "2. 6c 4l 2c 2s 4l 2c", "2. 6c 4l 2c 2s 4l 2c", "2. 6c 4n 2c 2s 4n 2c",
      "2. 6c 4l 2c 2s 4l 2c", "2. 6c 4l 2c 2s 4l 2c", "2. 6c 4l 2c 2s 4l 2c",
      "1. 7c 4l 2c 2s 4l 3c", "1. 7c 4l 2c 2s 4l 3c", "1. c . 4c 5f 2. s . 6f c", "2. c . 2c . 5f 4. 6f",
    ],
  },
  {
    name: "Ash Pyromancer", species: "Bearded vulture", waist: 21,
    regions: {
      u: "rustD", o: "rust", v: { ramp: "rustD", tone: 0 }, w: "cream", k: flat("#1e1a1e"), e: flat("#e8463c"), B: "bone",
      d: "black", n: "leather", z: "gold", L: "leather", i: "rustD", a: "rustD", f: "black",
      R: flat("#a8261a"), O: flat("#ec6a1e"), Y: flat("#fbb43a"), W: flat("#fff1a8"),
    },
    lamp: { x: 25, y: 7, r: 13, c: "#ffa040" },
    flicker: { O: "#f08428", Y: "#ffd25a" },
    sparks: [[[26, 0], [22, 2]], [[27, 1], [23, 0]]],
    marks: [[10, 22, 7, 34, "v"], [19, 23, 22, 33, "v"], [13, 13, 11, 20, "v"]],
    rows: [
      "", "11. 5u", "9. 9u 7. R", "8. 11u 5. R O R", "7. 9u 4w 4. R 2O R",
      "7. 8u 6w 2. R O Y O R", "7. 7u 2w k e k 2w 2. R O 2Y O R", "7. 7u 3w 3k 3B R O Y W Y R",
      "7. 7u 3w k 5B R O Y W Y O", "7. 6u 4w 2d 2. 2B . O 2Y O", "7. 6u 3w 3d 5. R 2O R",
      "6. 9u 2d u 6. 3n", "5. 12u d 2u . 4o n",
      "4. 3u 16o", "4. 2u 15o", "4. 3a 8o 2z 3o", "4. 3a 6o 2z 5o", "4. 3a 4o 2z 7o", "4. 3a 2o 2z 9o",
      "4. 3a 13o", "5. 2n 13o", "6. 14L",
      "6. 9o 2i 3o", "5. 10o 2i 3o", "5. 10o 2i 4o", "5. 10o 2i 4o", "4. 11o 2i 4o", "4. 11o 2i 5o",
      "4. 11o 2i 5o", "3. 12o 3i 5o", "3. 12o 3i 5o", "3. 12o 3i 6o", "2. 13o 3i 6o", "2. 13o 3i 6o",
      "2. 3o . 9o 3i 3o . 3o", "6. 4f 3. 5f",
    ],
  },
  {
    name: "Dusk Hunter", species: "Turkey vulture", waist: 21,
    regions: {
      H: "leather", q: "cloak", b: "wine", h: "flesh", e: flat("#1a1014"), B: "bone", s: "cloak", c: "moss",
      C: { ramp: "moss", tone: 0 }, x: "wood", X: "steel", T: flat("#dfe6ee"), t: flat("#bdb6a6"),
      n: "leather", L: "leather", l: "black", m: "blackD", f: "leather", F: "leather",
    },
    marks: [[7, 12, 15, 20, "L"], [22, 14, 19, 17, "t"], [22, 20, 19, 17, "t"]],
    glints: [[24, 14], [26, 17]],
    rows: [
      "", "7. q 2. 7H", "7. q . 9H", "8. q 9H", "8. q 9b", "6. 17H", "3. 22H",
      "9. 5h e 2h 4B", "9. 7h 6B", "10. 6h 6B", "8. 10s",
      "6. 12s", "4. 3s 14c", "3. 2s 16c 2. X", "3. s . 6c 2C 8c 3. X", "5. 6c 2C 8c 3. X", "5. 6c 2C 8c 3. X",
      "5. 2c 17x X 2T", "5. 2c 3x 2n 6c 3n 3. X", "5. 13c 6. X", "5. 13c 5. X", "5. 13L",
      "5. 6c 2C 6c", "4. 7c 2C 6c", "4. 7c 2C 7c", "4. 6c 3C 7c", "3. 7c 3C 7c", "3. 7c 3C 8c",
      "3. 5c 3m 2. 3l 5c", "3. 4c . 3m 2. 3l . 4c", "8. 3m 2. 3l", "8. 3m 2. 3l", "8. 3F 2. 3f", "8. 3F 2. 3f",
      "7. 4F 2. 5f",
    ],
  },
  {
    name: "Pale Sun Cleric", species: "King vulture", waist: 20,
    regions: {
      O: flat("#e8c25a"), h: "plum", w: "orange", e: flat("#f4f0e8"), E: flat("#1c1820"), B: "orange",
      k: flat("#24202a"), r: "flesh", f: "ash", a: "robe", A: "robe", o: "robe", v: { ramp: "robe", tone: 0 },
      T: "gold", S: flat("#fff1a8"), n: "leather", m: "steel", x: "wood", L: "leather", g: "leather",
    },
    marks: [[8, 22, 5, 34, "v"], [19, 22, 22, 34, "v"], [6, 12, 5, 16, "v"], [20, 12, 21, 16, "v"]],
    glints: [[22, 9], [23, 10], [11, 3]],
    rows: [
      "10. 7O", "8. 2O 7. 2O", "7. O 3. 4h 4. O", "6. O 3. 6h 4. O", "6. O 2. 7h 2w 2. O",
      "6. O 2. 4h e E h 3w . O", "6. O 2. 6h k 5B", "6. O 2. 6h 2k 2. 2B 2. m", "6. O 3. 6r 4. O . 3m",
      "6. O 2. 8f 3. O . 3m", "6. 14f . 5m", "4. 4a 10o 4A 3m",
      "3. 5a 2o 6T 2o 5A x", "3. 5a 2o 6T 2o 5A x", "3. 4a 3o T 4S T 3o 4A x", "3. 4a 3o T 4S T 3o 4A x",
      "3. 4a 3o 2T 2S 2T 3o 4A x", "3. 4a 3o 6T 3o 2A 3n", "3. 3n 4o 6T 3o 2A 3n", "5. 5o 6T 5o 2. x",
      "5. 5L 6T 5L 2. x", "5. 5o 6T 5o 2. x", "5. 5o 6T 6o . x", "4. 6o 6T 6o . x", "4. 6o 6T 6o . x",
      "4. 6o 6T 6o . x", "3. 7o 6T 6o", "3. 7o 6T 7o", "3. 7o 6T 7o", "2. 8o 6T 7o", "2. 8o 6T 8o",
      "2. 8o 6T 8o", "1. 9o 6T 8o", "1. 9o 6T 9o", "1. 10o 4T 10o", "7. 4g 4. 4g",
    ],
  },
  {
    name: "Ossuary Sentinel", species: "Andean condor", waist: 24,
    regions: {
      p: "steel", x: "wood", k: "comb", h: "condor", e: flat("#e8463c"), B: "bone", D: flat("#2a2228"), r: "robe", c: "black",
      b: "bone", a: "black", z: "bone", Z: "ironD", E: { ramp: "bone", tone: 2 }, n: "leather", l: "black", m: "blackD", f: "bone",
    },
    glints: [[12, 15], [22, 15], [12, 30], [22, 30], [6, 1]],
    rows: [
      "6. p", "5. 3p", "5. 3p 7. 3k", "6. x 5. 2h 4k", "6. x 4. 6h 2k", "6. x 3. 5h e 2h D 2B", "6. x 3. 8h 2D 3B",
      "6. x 4. 7h 3D 2B", "6. x 5. 4h 6. B", "6. x 3. 2r . 4r . 2r", "6. x . 13r", "4. 2b x 2b 11r 3b",
      "3. 3b x 3b 8a 5b", "3. 3b x 3b 8a 5b", "1. 2c 3b x 4a 13z", "1. 2c 2b a x 4a z 11Z z", "1. 3c 2a x 4a z 11Z z",
      "1. 3c a 3n 3a z 11Z z", "1. 3c a 3n 3a z 4Z 3E 4Z z", "1. 3c 2a x 4a z 3Z 5E 3Z z", "1. 3c 2a x 4a z 3Z E Z E Z E 3Z z",
      "1. 3c 2a x 4a z 3Z 5E 3Z z", "1. 3c 2a x 4a z 4Z 3E 4Z z", "1. 3c 2a x 4a z 4Z E Z E 4Z z", "1. 3c 2a x 4a z 11Z z",
      "1. 3c 2b x 4b z 11Z z", "1. 5c x 4m z 11Z z", "1. 5c x 4m z 11Z z", "1. 5c x 4m z 11Z z", "1. 5c x 4m z 11Z z",
      "1. 5c x 4m z 11Z z", "1. 5c x 4m 13z", "2. 4c x 4m 5. 4l", "2. c . 2c x 4m 5. 4l", "2. c 3. x 5f 4. 5f", "6. x",
    ],
  },
  {
    // A star-reader in a pointed cowl (the cinereous vulture's own ruff), his staff a crescent cradling a star.
    name: "Vesper Astromancer", species: "Cinereous vulture", waist: 20,
    regions: {
      c: "night", r: "indigo", a: "nightD", t: "silver", m: "silver", f: "lilac", g: "cinere", k: "beak",
      e: flat("#1a1210"), P: flat("#8a90b8"), S: flat("#cfe4ff"), O: flat("#7cc4ff"), W: flat("#ffffff"),
      b: "leather", n: "leather", x: "wood", l: "blackD", v: { ramp: "indigo", tone: 0 },
    },
    lamp: { x: 25, y: 3, r: 12, c: "#7cc4ff" },
    flicker: { O: "#a8d8ff", W: "#dff0ff" },
    marks: [[11, 22, 11, 32, "v"], [16, 22, 18, 32, "v"], [7, 23, 6, 32, "v"]],
    glints: [[22, 2]],
    rows: [
      "2. S", "2. 2c 18. m 5. m", "3. 3c 16. m 2. O 2. m", "4. 4c 14. m . O W O . m", "5. 5c 13. m . O . m", "6. 7c 11. 3m",
      "5. 11c 9. x", "5. 4c g 5f 10. x", "5. 3c g 2f e 2f P 2k 8. x", "5. 3c g 5f 4k 7. x", "5. 4c g 4f 2. k 8. x",
      "4. 5c 4g 2c 10. x", "3. 14c 8. x", "2. 16c 7. x",
      "2. 2a 3c 7r 3c 2a 6. x", "2. 2a 3c 7r 2c 7a 3n", "2. 2a 2c 9r c 8a 2n", "2. 3a 11r 6a 3. x", "2. 3a 11r 4a 5. x",
      "2. 3a 13r 7. x", "2. 2n a 3r 4b t 4b 2r 6. x", "3. 2n 13r 7. x",
      "4. 14r 7. x", "4. 6r S 7r 7. x", "3. 15r 7. x", "3. 12r S 3r 6. x", "3. 16r 6. x", "2. 3r S 13r 6. x",
      "2. 17r 6. x", "2. 17r 6. x", "2. 10r S 7r 5. x", "1. 19r 5. x", "1. 19r 5. x", "1. 19t 5. x",
      "4. 4l 3. 4l 10. x", "3. 5l 2. 5l 10. x",
    ],
  },
  // Era II, the Brutes: the biggest species in the flock, drawn to fill the whole tile.
  {
    // A giant of the California condor at his full size (Era II is bigger than Era I): a bare head with
    // its comb over a black ruff, stone pauldrons with thunder runes, a harness crossed on the chest
    // under a thunder medallion, the wild bird's red wing tag, stone gauntlets, feathered thighs.
    name: "Thunderfist Colossus", species: "California condor", waist: 32, era: 2, size: [40, 48], k: 4 / 3,
    regions: {
      B: "black", D: { ramp: "black", tone: 0 }, R: { ramp: "black", tone: 3 }, d: "black", w: "ash", T: flat("#e94b3c"), t: flat("#f5f5f5"),
      h: { ramp: "cHead", tone: 3 }, H: "cHead", n: { ramp: "cHead", tone: 0 }, r: flat("#8a2418"),
      e: flat("#2a0a0a"), E: flat("#ffe6c8"), p: "pBeak",
      g: "stone", G: { ramp: "stone", tone: 0 }, a: { ramp: "stone", tone: 3 }, s: "stone", c: "copper", o: "copper",
      y: flat("#ffd25a"), b: "leather", z: "copper", l: "legsG", L: { ramp: "legsG", tone: 0 }, k: "beak", K: flat("#2a262a"),
    },
    marks: [[10, 12, 19, 30, "b"], [29, 12, 20, 30, "b"], [9, 23, 12, 24, "D"], [30, 23, 27, 24, "D"], [14, 27, 17, 28, "D"], [25, 27, 22, 28, "D"]],
    rows: [
      "18. 4r", "16. 8h", "15. h 8H h", "5. g 8. h 10H h 8. g", "5. g 8. 2H e E 4H E e 2H 8. g", "4. 3g 7. n 4H 2p 4H n 7. 3g", "2. 8g 2. 2D . n 2H 4p 2H n . 2D 2. 8g", ". 5g G 4g . D B D B 2n 4p 2n B D B D . 4g G 5g", "12g c D 4B 4p 4B D c 12g", "3g G 3g G 3g c 7B 2p 7B c 3g G 3g G 3g", "8g a 2g c 16B c 2g a 8g", "g G 8g G c 16B c G 8g G g", ". 10c . 16B . 10c", ". 2T B 2w . 26B . 2w 3B", ". T t B 2w . 26B . 2w 3B", ". 2T B 2w . 2B R B R 3B R B R 9B R B R 3B . 2w 3B", ". 3B 2w . 3B R 5B R B 4o 6B R 4B . 2w 3B", ". 3B 2w . 10B o s y 2s o 10B . 2w 3B", ". 3B 2w . 10B o 2s y s o 10B . 2w 3B", "2. 2B 2w 2. 4B R B R 2B o s y 2s o B R B R 5B 2. 2w 2B", ". 6c 2. 4B R 3B o 2s y s o 2B R 5B 2. 6c", ". g G 3g G g . 9B 4o 9B . g G 3g G g", "8g . 22B . 8g", "8g . D B D 3B D B D 3B D B D 3B D B D B . 8g", "8g a . D 5B D 5B D 5B D B . a 8g", "8g a . 20B . a 8g", "2a G 2a G 2a g . 20B . g 2a G 2a G 2a", "2g G 2g G 3g . 2B D B D 3B D B D 3B D B D 3B . 3g G 2g G 2g", "2g G 2g G 3g . 3B D 5B D 5B D 4B . 3g G 2g G 2g", "2g G 2g G 2g 2. 20B 2. 2g G 2g G 2g", ". 7G 2. 20B 2. 7G", "10. 20b", "10. 8b 4z 8b", "9. 4s o 12b o 4s", "9. 5s 12b 5s", "10. 3s o 12b o 3s", "10. 6d . 6b . 6d", "9. 7d . 6b . 7d", "9. 7d 2. 4b 2. 7d", "10. 6d 8. 6d", "11. 5l 8. 5l", "11. l L 3l 8. 3l L l", "11. 5l 8. 5l", "11. l L 3l 8. 3l L l", "11. 5l 8. 5l", "9. 7k 8. 7k", "8. 9k 6. 9k", "8. K . K . K 2. 2K 6. 2K 2. K . K . K",
    ],
    // In profile, facing right: the clips that move him across the ground turn him with side: 1.
    side: [
      "19. 4r", "18. 6h", "17. H 6h 2H", "17. 5H E e 2H", "12. g 4. 8H 3p", "11. 3g 3. 8H 4p", "9. 3g G 3g 2. 8n 3p", "8. 11g 6n g G . p", "7. 3g G 4g G 4g B D 3B 2G", "7. 4g G 4g G 3g 2B D 2B D G", "7. g a 9g a g 4B D B G", "7. 13g 6B G", "8. 12c 2B 2b 3B", "10. 2B 2w 2B 2T 5B 2b 2B", "8. 4B 2w 2B T t 5B 2b 4B", "8. 4B 2w 2B 2T 6B 2b 4B", "7. 5B 2w 10B 2b D 2B 2o", "7. 5B 2w 11B 2b 2B o s", "7. 2B R 2B 2w 12B 2b B o y", "7. B D B D B 2w 12B 2b B o y", "7. 4B 2c o 5c o 2c 5B 2b o s c", "7. 4B . 9a g . 4B 2b 2o G", "7. 4B G 8g 3a 5B 2b G g G", "7. 3B R G 9g 2a 7B G g G", "7. 2B D B G 2g o 6g 2a 5B R B G g G", "7. 4B G 9g 2a 4B D B D 2G D", "7. 4B G 7g G 3g 3B R 2B 4G", "7. D 3B G 2g o 4g 4G 2B D B D B 4G", "6. D 2B 2D G 7g G 3g 5D B 4G", "6. D 4B G 7g 3G g 6B 3G", "5. D 5B . 10G . 6B", "4. D 3B 21b", "3. D 4B 16b 4z b", "3. D 4B 4b . s o 5s o s . 6b", "2. D 5B 4b . 9s . 6b", "8. 4b 2. 7s 2. 6b", "8. 2b 14d 5b", "10. 14d 5b", "10. 14d 4b", "10. d . 11d", "12. 4l 2. 4l", "12. L 3l 2. L 3l", "12. 4l 2. 4l", "12. L 3l 2. L 3l", "12. 4l 2. 4l", "10. 18k", "9. 19k", "10. K 2. K 2. K 2. K 2. K . K 2. K",
    ],
  },
  {
    // The Himalayan vulture as a mountain, at his full size: pale down and a blue face under a horned
    // bone helm, a buff ruff, yak-fur pauldrons under snow with ice spikes, slate lames and a necklace
    // of teeth, bracers bound with rope, wrapped boots, and a maul that is a boulder lashed to a log.
    name: "Avalanche Juggernaut", species: "Himalayan vulture", waist: 32, era: 2, size: [40, 48], k: 4 / 3,
    regions: {
      h: { ramp: "snowH", tone: 3 }, H: "snowH", w: "iceSkin", E: flat("#2a1a10"), P: flat("#8a7a60"), p: "pBeak",
      O: "bone", I: flat("#cfe4ff"), u: "buff", S: flat("#f4f6fa"), Z: flat("#e8eef6"), f: "yak", F: { ramp: "yak", tone: 0 },
      a: "slate", A: { ramp: "silver", tone: 2 }, d: { ramp: "slate", tone: 0 }, b: "leather", N: { ramp: "leather", tone: 0 },
      n: "leather", r: "rope", q: "rope", m: "stone", M: { ramp: "stone", tone: 0 }, x: "wood", l: "leather", L: { ramp: "leather", tone: 0 }, k: "blackD",
    },
    glints: [[3, 6]],
    rows: [
      "4. 2O 20. 2O", "5. 2O 18. 2O", "6. 3O 2. 10O 2. 3O", "8. 16O", "10. 12O", "3. I 6. 2h 8H 2h 6. I", "3. I 5. h H w E w H 2P H w E w H h 5. I", "2. S I S 4. h 2H w 2H 2p 2H w 2H h 4. S I S", ". 5S 3. h 4H 4p 4H h 3. 5S", "2S 4f S . 2u 4H 4p 4H 2u . S 4f 2S", "S 6f S 5u 2H 2p 2H 5u S 6f S", "2f F 6f 6u 2p 6u 6f F 2f", "5f F 4f 5u 2p 5u 4f F 5f", "10f F 10u F 10f", "7a F 16a F 7a . 2x", "a A 3a A a F a 14r a F a A 3a A a . 2x", ". 5f . F 2a O 4a A d 4a O 2a F . 5f 2. 2x", ". 2f F 2f . F 2a 4A a A d 2a 2A 3a F . 2f F 2f 2. 2x", ". 5f . F a A 5a A d 7a F . 5f 2. 2x", ". 5f . F a A 5a A d 7a F . 5f 2. 2x", ". 5f . F d 6a A d 6a d F . 5f 2. 2x", ". 2f F 2f . F a 14d a F . 2f F 2f 2. 2x", ". 5b . F a 2A a d A 5a d A 3a F . 5b 2. 2x", ". b 3r b . F 4a d 6a d 4a F . b 3r b 2. 2x", ". 5b . F 4a d 6a d 4a F . 5b 2. 2x", ". b 3r b . F 16d F . b 3r b 2. 2x", ". 5b . F a d A 4a d 2A 4a d a F . 5b 2. 2x", "6n . F a d 5a d 6a d a F 4. 7n", "6n . F a d 5a d 6a d a F 4. 7n", "n N n N 2n . F 16d F 4. n N n N n N n", ". 4n 2. F 4a d A 5a d A 3a F 4. 6n", "8. 4a d 6a d 4a 9. 2x", "5. 22r 6. 2x", "5. 10r 2O 10r 6. 2x", "6. 20f 7. 2x", "6. f F 4f F 6f F 4f F f 7. 2x", "6. 4f F 10f F 4f 7. 2x", "6. 2f . 3f . 6f . 3f . 2f 5. 7Z", "8. 6f 4. 6f 6. 4m 2q 4m", "8. 6l 4. 6l 5. 2m M 2m 2q 2m M m", "8. l L l L 2l 4. 2l L l L l 5. 5m 2q 4m", "8. 6l 4. 6l 5. 11q", "8. l L l L 2l 4. 2l L l L l 5. 2m M 2m 2q 4m", "8. 6l 4. 6l 5. 5m 2q m M 2m", "8. 6l 4. 6l 5. 5m 2q 4m", "7. 7k 4. 7k 5. 2m M m 2q 3m", "6. 9k 2. 9k 5. 7m", "6. 9k 2. 9k",
    ],
    // In profile, facing right: the clips that move him across the ground turn him with side: 1.
    side: [
      "7. 2O 16. O", "8. O 15. O", "9. O 2. 10O 2. O", "10. 14O", "11. 12O", "10. I H 10h H", "10. I h 6H w E w 2P", "9. S I S 6H 3w H 4p", "8. 7S 7H 5p", "7. 10S 5u H 2. 2p", "6. S 10f S 6u", "6. 12f 6u", "6. 3f F 6f F f 6u", "6. 7f F 4f 4u", "6. 12f 7a 8. 2x", "6. 12F 8r 7. 2x", "7. F a 7f 3a O 3a O a O a 6. 2x", "7. F a 7f 6a A 3a A 6. 2x", "7. F a 2f F 4f 10a A 6. 2x", "7. F a 7f 9a 2A 6. 2x", "7. F a 5f F f 10a A 6. 2x", "7. F d 7f 11d 6. 2x", "7. F a 7b 11a F 5. 2x", "7. F a b 5r b 7a A 3a 2F 4. 2x", "7. F a 7b 11a 3F 3. 2x", "7. F d b 5r b 11d . 3F 2. 2x", "7. F a 7b 11a 2. 3F . 2x", "7. F a . 6n 5a A 4a A 3. F 5n", "7. F a 7n 11a 4. 5n", "6. 2F d n N n N n N n 11d 4. n N n N n", "5. 2f F a 6n . 11a 4. 5n", "5. 3F 19a 6. 2x", "4. 2f 21r 6. 2x", "4. 2F 17r 2O 2r 6. 2x", "3. 24f 6. 2x", "2. 4F 2f F 3f F 9f F 4f 6. 2x", "6. 11f F 7f F f 6. 2x", "7. 2f . 5f . 5f . 4f 5. 7Z", "8. 5l 3. 6l 8. 4m 2q 4m", "8. l L 3l 3. l L l L 2l 7. 2m M 2m 2q 2m M m", "8. 5l 3. 6l 7. 5m 2q 4m", "8. l L 3l 3. l L l L 2l 7. 11q", "8. 5l 3. 6l 7. 2m M 2m 2q 4m", "8. l L 3l 3. l L l L 2l 7. 5m 2q m M 2m", "8. 5l 3. 6l 7. 5m 2q 4m", "7. 7k 2. 10k 4. 2m M m 2q 3m", "6. 8k . 11k 5. 7m", "6. 8k . 12k",
    ],
  },
  {
    // Era II. A lappet-faced vulture (the most powerful vulture of Africa, its bare red head hung with
    // folds of skin) as an executioner: a pointed hood over the bare face, an iron collar and a chain, one
    // great rusted pauldron with spikes, a forearm wound in chain, an apron, the bird's white thighs,
    // and a headsman's axe standing at his side, its edge red.
    name: "Gallows Headsman", species: "Lappet-faced vulture", waist: 32, era: 2, size: [40, 48], k: 4 / 3,
    regions: {
      O: "wine", o: { ramp: "wine", tone: 0 }, h: { ramp: "flesh", tone: 3 }, H: "flesh", n: { ramp: "flesh", tone: 0 },
      E: flat("#1a0a08"), e: flat("#f2c8b0"), p: "pBeak", P: { ramp: "pBeak", tone: 0 },
      c: "iron", C: { ramp: "steel", tone: 2 }, R: "rust", r: { ramp: "rustD", tone: 1 }, a: { ramp: "rust", tone: 3 }, S: { ramp: "steel", tone: 2 },
      A: "rustD", f: "cinere", F: { ramp: "cinere", tone: 0 }, g: "leather", G: { ramp: "leather", tone: 0 }, u: { ramp: "leather", tone: 2 },
      b: { ramp: "leather", tone: 0 }, y: "gold", l: "leather", L: { ramp: "leather", tone: 0 }, w: "ash", W: { ramp: "ash", tone: 0 },
      i: "ironD", I: { ramp: "iron", tone: 2 }, k: "blackD", x: "wood", m: "steel", M: { ramp: "steel", tone: 0 }, q: flat("#9a1e1e"),
    },
    glints: [[36, 7]],
    rows: [
      "15. 2O 15. 2M", "15. 2O 15. 2x", "14. 4O 14. 2x", "14. 4O 14. 2x M", "13. 6O 13. 2x M q", "5. S 5. 10o 11. 2x M m q", "5. S 5. o H 6h H o 11. 2x M 2m q", "2. S 2. S 2. S 2. o H 2h 2p 2h H o 11. 2x M 3m q", "2. S 2. S 2. S 2. o H E e 2p e E H o 9. 2M 2x M 3m q", "2. S 2. S 2. S . O o n H 4p H n o O 7. 3M 2x 3M 2m q", ". 9S O o n H 4p H n o 2O 7. 2M 2x 3M 2m q", "2. 8R O o 2n 4p 2n o 2O 9. 2x 4M m q", ". R 5a 4R o 3n 2P 3n o 2O 4u 5. 2x 3M 2m q", "11R 4c 2P 5c 6u 4. 2x 3M 2m q", "C c C c C c C c C c C 4A 2C 5A 6u 4. 2x M 3m q", "11R 4A a C 5A 6u 4. 2x M 3m q", "11r 2a 2A a r c A 3a 6u 4. 2x M 2m q", "11r 4A a r C 4A 6G 4. 2x M m q", "10r 5A a r A c 7A F 3f 2. 2x M q", ". 8r 6A a r A C 7A F 3f 2. 2x", ". 3f 2F 9A a r 2A c 6A F 3f 2. 2x", ". 3f 2F A 2r 6A a r 2A C 3A 2r A F 3f 2. 2x", ". 3f 2F 3A 11r c 2r 3A F 3f 2. 2x", ". 3f 2F A a 12A C 3A a A F 3f 2. 2x", ". 3f 2F 15A c 4A F 3f 2. 2x", ". 3f 2F A 14r C 3r A c C c C c . 2x", "C c C c C c A a 14A c A a A C c C c C 4g", "c C c C c C . 18A . c C c C 5g", "C c C c C c . A 16r A 5. g 4G", "c C c C c C 8b 4y 8b 4. 5g", "C c C c C c 8b y 2b y 8b 5. 4g", "c C c C c C 3. c . 10l . c 9. 2x", "7g 2. c . 10l . c 9. 2x", "7g 4. 2l L 4l L 2l 11. 2x", "7G . 3w 2l L 4l L q l 3w 8. 2x", "2g G g G 2g 4w 2l L 4l L 2l 4w 7. 2x", "7g 2w W w 2l L l 2L l L 2l w W 2w 7. 2x", ". 5g . 3w W w q L l 2L l L l w W 3w 7. 2x", "7. 3w W w 2q l 2L l L l w W 3w 7. 2x", "8. i I 2i l L 4l L l 2i I i 8. 2x", "8. i I 2i 8l 2i I i 8. 2x", "8. 4I l I l . l . l 5I 8. 2x", "8. i I 4i 4. 4i I i 8. 2x", "8. i I 4i 4. 4i I i 8. 2x", "8. 6k 4. 6k 8. 2M", "7. 8k 2. 8k 7. 2M", "7. 8k 2. 8k 7. 2M", "7. 8k 2. 8k 7. 2M",
    ],
    // In profile, facing right: the clips that move him across the ground turn him with side: 1.
    side: [
      "12. 2O 18. 2M", "11. 4O 17. 2x", "11. 6O 15. 2x", "10. 9O 13. 2x M", "10. 7O 4o 11. 2x M q", "9. 7O o H 3h H 10. 2x M m q", "9. 7O o H 3h H 10. 2x M 2m q", "7. S . 7O o 5H 10. 2x M 3m q", "2. S 4. S . 7O o H e E H 4p 5. 2M 2x M 3m q", "2. 2S 2. 2S . 7O o 4H 2p P 3p 2. 3M 2x 3M 2m q", "3. 2S . 2S 8O o n 4H 4p P 3. 2M 2x 3M 2m q", "3. 5S 8O o n 3H n 3. 2P 5. 2x 4M m q", ". S 2. 2S . 8R O o 5n 10. 2x 3M 2m q", ". 2S 2. 13R 4n 10. 2x 3M 2m q", "2. 2S C c C c C c C c C c C c C c C 2n 11. 2x M 3m q", "4. 2R 6a 8R 2A C 9. 2x M 3m q", "4. 16R a c a 9. 2x M 2m q", "4. 16r C 3A a 7. 2x M m q", "4. 16r 4A a 7. 2x M q", "5. 14r 5A 2a 6. 2x", "7. 10r c 6A 2a 6. 2x", "7. 2A F 6f C 7A 2a F 5. 2x", "7. 2A F 6f 9A a 2F 4. 2x", "7. 2A F 6f 6r 4A 3F 3. 2x", "7. A a F 6f 6A 4r . 2F 3. 2x", "7. 2A F 6f 9A 3. 2F 2. 2x", "7. 2r c C c C c C c 9r 3. 2F . 4g", "6. 2F a C c C c C c C 8A 5. F 5g", "5. 3f A c C c C c C c 7r A 6. g 4G", "4. 2F 3b C c C c C c C 7b 2y b 4. 5g", "4. 2f 3b c C c C c C c 7b 2y b 5. 4g", "3. 4F c w C c C c C c C 2w 3l L 4l 6. 2x", "2. 5f c w 8g w 3l L 4l 6. 2x", ". 7F w 8g w 3l L q l L l 6. 2x", "8. W 8G w 3l L 2q L l 6. 2x", "8. W 2g G 2g G 2g 2w 2l L 2l L 2l 5. 2x", "8. 2W 6g w W w 2l 2L l L 2l 5. 2x", "8. 11W 2l L l 2L 2l 5. 2x", "8. 2W 9w 2l L 2l L 2l 5. 2x", "9. i I 2i 2. i I 2i 2l L 2l L 2l 5. 2x", "9. i I 2i 2. i I 2i . l L 2l L 2l 5. 2x", "9. i I 2i 2. 4I . 4l L 2l 5. 2x", "9. i I 2i 2. i I 2i 13. 2x", "9. i I 2i 2. i I 2i 13. 2x", "8. 5k 2. 5k 12. 2M", "7. 16k 9. 2M", "7. 16k 9. 2M", "7. 16k 9. 2M",
    ],
  },
  {
    // Era II. A griffon vulture (Europe's great Gyps, a white ruff round its neck) as the warden of a
    // grave-church: a bronze bell for a helm, the ghost light in its slit; a tomb slab for a tower shield,
    // a bell carved in it and two candles burning on its top; dark iron plate under a black tabard with
    // the bell sign, and a bell hanging from the crook of his staff.
    name: "Gravebell Warden", species: "Griffon vulture", waist: 32, era: 2, size: [40, 48], k: 4 / 3,
    regions: {
      z: "bronze", Z: { ramp: "bronze", tone: 0 }, Y: { ramp: "bronze", tone: 3 }, y: "bronze", v: flat("#4a8a74"),
      s: flat("#0e0c10"), e: flat("#8ef0e0"), p: "pBeak", P: { ramp: "pBeak", tone: 0 }, W: "bone",
      A: "ironD", a: { ramp: "iron", tone: 2 }, d: { ramp: "ironD", tone: 0 }, T: "black", b: "leather", j: "iron",
      g: "stone", G: { ramp: "stone", tone: 0 }, w: flat("#e8e0c8"), F: flat("#8ef0e0"),
      f: "griffon", D: { ramp: "griffon", tone: 0 }, n: "leather", N: { ramp: "leather", tone: 0 }, i: "ironD", I: { ramp: "iron", tone: 2 }, k: "blackD",
      x: "wood", q: "bronze", Q: { ramp: "bronze", tone: 0 },
    },
    glints: [[33, 8]],
    rows: [
      "17. 4z", "17. 4z 13. 4j", "15. 8z 11. 4j", "15. 7z v 14. j", "3. F 6. F 3. z 8Y z 10. 2x . j", "2. 2F 5. 2F 3. 10z 10. 3Q", "2. 2w 5. 2w 3. z s e 4s e s z 9. Q 3q Q", "2. 2w 5. 2w 3. 10z 9. 5q", "2. 2w 5. 2w 3. z v 7z v 8. 7q", "3. w 6y 4. 2z v z 2p 4z 8. 7q", ". 3y 5g w 2y . 4z s 2p s 4z 7. 7q", "y 11g y 5Z 2p 5Z W 4z . 9q", "y 11g y 5W 2p 5W z 4Y z 9Q", "y 11g y 5W 2P 5W 6z 3. x 2j", "y 11g y A W A W A W A W A W A W 6z 3. 2x", "y 11g y 12A 6z 3. 2x", "y 11g y 4a A 2d A 4a 6z 3. 2x", "y 11g y 4a A 2d A 4a 6Z 3. 2x", "y 11g y 4a A 2d A 5a A D 3f 3. 2x", "y 11g y 5A 2d 7A D 3f 3. 2x", "y 4g 3G 4g y 5A 2d 7A D 3f 3. 2x", "y 3g G 3g G 3g y 5A 2d 7A D 3f 3. 2x", "y 3g G 3g G 3g y 14d D 3f 3. 2x", "y 3g G 3g G 3g y 5A 2d 7A D 3f 3. 2x", "y 2g G 5g G 2g 2n 4A 2d 7A D 3f 3. 2x", "y 2g 7G 2g 2n 4A 2d 7A 5Y 2. 2x", "y 5g G 5g 2n 4A 2d 7A 5z 2. 2x", "y 11g 2n 4A 2d 7A 5z 2. 2x", "y 11g y 5A 2d 8A 2. 6n", "y 11g y 5A 2d 8A 2. n 5N", "y 11g y 4b 4Y 7b 2. 6n", "y 11g y 4b 4Y 7b 2. 6n", "y 11G y 2A 8T 5A 6. 2x", "y 5g G 5g y 2A 2T 2Y 4T 5A 6. 2x", "y 5g G 5g y 2d T Y 2y Y 3T 5d 6. 2x", "y 5g G 5g y 2A T Y 2y Y 3T 5A 6. 2x", "y 5g G 5g y 2d T 4y 3T 5d 6. 2x", "y 5g G 5g y 2A 2T 2j 4T 5A 6. 2x", "y 11G y I i 8T i I i 8. 2x", "y 11g y I i 8T i I i 8. 2x", "y 11g y 3I 6T 4I 8. 2x", "y 11g y I 2i 6T 2i I i 8. 2x", "y 11g y I 2i 6T 2i I i 8. 2x", "y 11g y I 2i T . T . T 3i I i 8. 2x", "13y 4k 4. 5k 8. 2x", ". 11y 6k 2. 7k 7. 2x", "11. 7k 2. 7k 7. 2x", "11. 7k 2. 7k 7. 2x",
    ],
    // In profile, facing right: the clips that move him across the ground turn him with side: 1.
    side: [
      "13. 5z", "12. 7z 15. 4j", "11. z v 7z 14. 4j", "11. 9z 17. j", "10. z 9Y z 13. 2x . j", "10. 12z 12. 3Q", "10. 7z 2s e 2s 6. F 4. Q 3q Q", "10. z v 10z 5. 2F 2. F . 5q", "9. 14z 4. 2w . 2F 7q", "9. 5z v 5z 4p 3. 2w . 2w 7q", "9. 12Z 3p P 2. 2w . 2w 7q", "9. 11W z 2. 2P 9y 6q", "9. 12W 4. y G 6g y 6Q", "10. 10W 5. y G 6g y x 2j", "9. 4A z 3Z z 4A 3. y G 6g y 2x", "9. 3A 5z v z 3A 3. y G 6g y 2x", "8. 4A 8z a 2A 2. y G 6g y 2x", "8. 4A 8z A a A 2. y G 6g y 2x", "8. 5A 6Y 2A 2a 2. y G 6g y 2x", "8. A a 4A D 3f 3A 2a 2. y G 6g y 2x", "8. 6A D 3f 3A 2a D . y G 3g G 2g y 2x", "8. 6A D 3f 3A 2a 2D y G 2g G g G g y 2x", "8. 6A D 3f 3A 2a 2D y G 2g G g G g y 2x", "8. A 4d A D 3f 3A a A . D y G 2g G g G g y 2x", "8. 5A 2d 4f 3Y 2f 3n g G 3g G y 2x", "8. A a 5A 4f 3Y 2f 3n g 5G y 2x", "8. 7A 4D 3Y 2D 3N 6g y 2x", "7. D 15d 2. y G 6g y 2x", "6. 2f 15A 2. y G 6g y 2n", "5. 3D 15A 2. y G 6g y 2N", "5. 3f 11b 2Y 2b 2. y G 6g y 2n", "4. 4D 11b 2Y 2b 2. y G 6g y 2n", "3. 5f 3T 5A 7T 2. y 7G y 2x", "2. 6D 3T 5A 7T 2. y G 3g G 2g y 2x", ". 7f 3T 5d 7T 2. y G 3g G 2g y 2x", "8. 3T 5A 7T 2. y G 3g G 2g y 2x", "8. 3T 5d 7T 2. y G 3g G 2g y 2x", "8. 3T 5A 7T 2. y G 3g G 2g y 2x", "8. 3T i I 3i I i 2I 3T 2. y 7G y 2x", "8. 3T i I 3i I i 2I 3T 2. y G 6g y 2x", "8. 3T i I 3i I i 2I 3T 2. y G 6g y 2x", "11. i I 3i I i 2I 3T 2. y G 6g y 2x", "11. i I 3i I i 2I 3T 2. y G 6g y 2x", "11. i I 3i I i 2I 3T 2. y G 6g y 2x", "10. 6k . 5k 3. y G 6g y 2x", "9. 16k y G 7y 2x", "9. 16k 9y 2x", "9. 16k 9. 2x",
    ],
  },
];

// The grid: 30 x 36 for Era I; a brute has its own, bigger one (war.size), set before each use.
let W = 30, H = 36;
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const luma = (s) => { const [r, g, b] = hex(s); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
const mix = (a, b, t) => "#" + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t).toString(16).padStart(2, "0")).join("");

function expand(row) {
  let out = "";
  for (const tok of row.split(" ").filter(Boolean)) {
    const m = tok.match(/^(\d*)(.)$/);
    out += m[2].repeat(m[1] ? +m[1] : 1);
  }
  return out.padEnd(W, ".").slice(0, W);
}

function cells(war, side) {
  useSize(war);
  const g = (side && war.side ? war.side : war.rows).map(expand);
  while (g.length < H) g.push(".".repeat(W));
  // Folds and seams drawn over a region, only where it already has ink.
  // The profile is drawn whole: the front's marks would cross it where its own seams are not.
  for (const [x0, y0, x1, y1, ch] of (side && war.side ? [] : war.marks) ?? []) {
    // A 4-connected line: a diagonal step takes a corner pixel, so a fold is a stroke, not dots.
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    const put = (x, y) => { if (g[y][x] !== ".") g[y] = g[y].slice(0, x) + ch + g[y].slice(x + 1); };
    let px = x0, py = y0;
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
      if (i && x !== px && y !== py) put(x, py);
      put(x, y); px = x; py = y;
    }
  }
  return g;
}

// Each connected mass is shaded as a form lit from the top-left: a light, a mid and a shadow band
// across its box, a highlight rim where it faces the light, its darkest step where it turns away.
function shade(war, flick, grid) {
  const g = grid ?? cells(war);
  const at = (x, y) => (y < 0 || y >= H || x < 0 || x >= W ? "." : g[y][x]);
  const comp = new Int32Array(W * H).fill(-1), boxes = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (g[y][x] === "." || comp[y * W + x] >= 0) continue;
    const id = boxes.length, ch = g[y][x], st = [[x, y]], b = { x0: x, x1: x, y0: y, y1: y };
    comp[y * W + x] = id;
    while (st.length) {
      const [cx, cy] = st.pop();
      b.x0 = Math.min(b.x0, cx); b.x1 = Math.max(b.x1, cx); b.y0 = Math.min(b.y0, cy); b.y1 = Math.max(b.y1, cy);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (at(nx, ny) === ch && comp[ny * W + nx] < 0) { comp[ny * W + nx] = id; st.push([nx, ny]); }
      }
    }
    boxes.push(b);
  }
  const tone = new Int8Array(W * H).fill(-1), col = new Array(W * H).fill(null);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ch = g[y][x];
    if (ch === ".") continue;
    const reg = war.regions[ch];
    if (!reg) { col[y * W + x] = "#ff00ff"; continue; }
    if (reg.c) { col[y * W + x] = flick && war.flicker?.[ch] ? war.flicker[ch] : reg.c; continue; }
    const ramp = RAMPS[typeof reg === "string" ? reg : reg.ramp];
    if (reg.tone !== undefined) { col[y * W + x] = ramp[reg.tone]; continue; }
    const b = boxes[comp[y * W + x]], bw = b.x1 - b.x0, bh = b.y1 - b.y0;
    const up = at(x, y - 1) !== ch, dn = at(x, y + 1) !== ch, lf = at(x - 1, y) !== ch, rt = at(x + 1, y) !== ch;
    let t;
    if (bw >= 3 && bh >= 3) {
      const s = ((x - b.x0) / bw) * 0.45 + ((y - b.y0) / bh) * 0.55;
      t = s < 0.3 ? 2 : s < 0.75 ? 1 : 0;
      if (up && lf && !dn && !rt) t = 3;
      else if ((up || lf) && !dn && !rt) t = Math.min(3, t + 1);
      else if ((dn || rt) && !up && !lf) t = Math.max(0, t - 1);
    } else {
      t = 1;
      if ((dn || rt) && !up && !lf) t = 0;
      else if (up && lf && !dn && !rt) t = 3;
      else if ((up || lf) && !dn) t = 2;
    }
    tone[y * W + x] = t;
    col[y * W + x] = ramp[t];
  }
  // A step with no neighbour of its own in the mass takes the step most of them have:
  // clusters, not speckle. Twice, so a pair left alone by the first pass settles too.
  for (let pass = 0; pass < 2; pass++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, t = tone[i];
    if (t < 0) continue;
    const nb = [i - 1, i + 1, i - W, i + W].filter((j) => comp[j] === comp[i]);
    if (nb.some((j) => tone[j] === t)) continue;
    const count = [0, 0, 0, 0];
    for (const j of nb) count[tone[j]]++;
    let best = count.indexOf(Math.max(...count));
    if (!nb.length) continue;
    if (count[best] < 2) best = nb.map((j) => tone[j]).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
    tone[i] = best;
    const reg = war.regions[g[y][x]];
    col[i] = RAMPS[typeof reg === "string" ? reg : reg.ramp][best];
  }
  // A local light: edges facing it take the top step, warmed toward its colour.
  if (war.lamp) {
    const L = war.lamp;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (tone[i] < 0) continue;
      const dx = L.x - x, dy = L.y - y, d = Math.hypot(dx, dy);
      if (d > L.r || d < 1) continue;
      const sx = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : 0, sy = sx ? 0 : Math.sign(dy);
      if (at(x + sx, y + sy) === g[y][x]) continue;
      const reg = war.regions[g[y][x]], ramp = RAMPS[typeof reg === "string" ? reg : reg.ramp];
      // Two strengths only, near and far, so the lit edge is a run of one colour.
      const near = d < L.r * 0.55;
      col[i] = mix(ramp[near ? 3 : 2], L.c, near ? (flick ? 0.5 : 0.42) : 0.3);
    }
  }
  // A dark mass's edge climbs one step of its own ramp, so it holds off the Nest's grey.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (tone[i] < 0 || tone[i] >= 3) continue;
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) === ".");
    if (!edge || luma(col[i]) >= 0.13) continue;
    const reg = war.regions[g[y][x]];
    col[i] = RAMPS[typeof reg === "string" ? reg : reg.ramp][tone[i] + 1];
  }
  for (const [x, y] of war.glints ?? []) for (const xx of [x, x + 1]) if (col[y * W + xx]) col[y * W + xx] = GLINT;
  // Sparks belong to a lit flame: none once a pose has put the fire out.
  if (g.some((r) => r.includes("W"))) for (const [x, y] of war.sparks?.[flick ? 1 : 0] ?? []) col[y * W + x] = "#ffd25a";
  // Selective outline: where the outline faces the light it is the mass's own darkest step.
  const out = col.slice();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (col[i]) continue;
    const inR = x + 1 < W && col[i + 1] && tone[i + 1] >= 0, inD = y + 1 < H && col[i + W] && tone[i + W] >= 0;
    const any = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) !== ".");
    if (!any) continue;
    let c = K;
    if (inR || inD) {
      const j = inD ? i + W : i + 1, ch = g[Math.floor(j / W)][j % W], reg = war.regions[ch];
      const ramp = RAMPS[typeof reg === "string" ? reg : reg.ramp];
      // Only a light material softens its line: a dark one's darkest step would sit on the Nest's grey.
      if (ramp && luma(ramp[0]) >= 0.2) c = ramp[0];
    }
    out[i] = c;
  }
  return out;
}

