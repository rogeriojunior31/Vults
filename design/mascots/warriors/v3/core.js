const K = "#15141a"; // outline: Zeca's, one step above the island's black

// Ramps dark -> light, four whole steps; metal runs wide and cool, cloth narrow and warm.
const RAMPS = {
  pilot: ["#24403f", "#346060", "#4c8282", "#6ea8a4"],
  pilotS: ["#3e6a6a", "#5a8c8a", "#7aaeaa", "#a0d0c8"],
  skinD: ["#221e26", "#3a3240", "#584c5c", "#7a6c7c"],
  gdown: ["#7e7464",  "#b2a890",  "#d8d0ba",  "#f2ede0"],
  gbeak: ["#4a4234",  "#7a6c52",  "#a8966e",  "#d0be92"],
  scale: ["#2e2e34",  "#4e4e56",  "#74747c",  "#9c9ca4"],
  wool: ["#2a2e3a",  "#434a5a",  "#636b7e",  "#8a92a4"],
  woolD: ["#1c1f28",  "#2a2e3a",  "#3c4252",  "#565e72"],
  lichen: ["#3a423e",  "#5a645e",  "#7e8a82",  "#a8b2a8"],
  fleece: ["#8a8270",  "#b8ae96",  "#dcd4be",  "#f4f0e4"],
  ruffr: ["#4a3a2e", "#6e5844", "#947a60", "#bba184"],
  vhead: ["#7a2224", "#b83a34", "#e0604c", "#f4927a"],
  scarlet: ["#6a1820", "#9a2430", "#c23a3e", "#e0605a"],
  plate: ["#3a3e4a", "#565c6c", "#7a8294", "#a8b0c0"],
  vwing: ["#3a2818", "#5e4430", "#8a6a4a", "#b8966c"],
  wing:   ["#1c1410", "#2e2018", "#4a3626", "#6e553c"],
  ice:    ["#5a7ca8", "#8cb4dc", "#c4dcf2", "#eef6ff"],
  iron:   ["#2a2d37", "#4a505e", "#767e90", "#b4bccb"],
  ironD:  ["#22242c", "#363a45", "#525867", "#767e8f"],
  cloak:  ["#221a28", "#35293e", "#4c3c57", "#67536f"],
  lining: ["#3e1219", "#5e1c24", "#80292f", "#a33a3c"],
  gold:   ["#6b4a1e", "#9c7430", "#d0a64a", "#f2d98a"],
  steel:  ["#4a5260", "#7d8796", "#bcc6d2", "#eef3f7"],
  // A plate arm a step lighter than the iron it hangs over, so a drawn one reads on the chest.
  // His robe's sleeve a step lighter than the robe it hangs over, so a drawn arm reads on it.
  pyroS: ["#4e2218", "#7a3622", "#a44e30", "#c87048"],
  ivoryS: ["#4a4460", "#6a6480", "#d2ccd8", "#f2eee6"],
  starS: ["#141a42", "#1e2a5e", "#2e3f86", "#4a62b4"],
  duskS: ["#3a3848", "#52506a", "#6a6884", "#8a88a4"],
  wineS: ["#5e1a22", "#701e28", "#963038", "#b8504e"],
  plateS: ["#3a3e4a", "#5e6676", "#8e98aa", "#c4ccd8"],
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
  obsid: ["#141118", "#251f2e", "#3b3249", "#5c5070"],
  condH: ["#4a3638", "#7a5a5a", "#9e7c78", "#c4a09a"],
  condC: ["#1e1418", "#3a282c", "#56383e", "#744e52"],
  jade: ["#1a4a3a", "#2a7458", "#3ea67a", "#7ad8a8"],
  vine: ["#1e3a1c", "#2e5a26", "#467e32", "#6aa648"],
};
const flat = (c) => ({ c });
const GLINT = "#f6f8fb";

const WARRIORS = [
  {
    id: "knight", name: "Carrion Knight", species: "Black vulture", waist: 21,
    regions: {
      h: "iron", v: "iron", y: flat("#ffb347"), k: flat("#15141a"), r: "ash", c: "cloak", w: "lining", p: "iron", a: "ironD",
      m: "iron", M: "ironD", g: "gold", q: "leather", s: "steel", b: "leather", t: "iron", l: "ironD", L: "blackD", n: "iron", f: "iron",
      A: "plateS", G: "iron",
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
    // His other views: "bare", the greatsword left standing in the ground on its own and both arms hanging
    // free, and "front", the helm turned to you: both ember eyes either side of the beaked visor. A view
    // takes no marks, so the cape's red lining and the seams are drawn into them.
    views: {
      bare: [
        "",
        "12. 4h",
        "10. 8h",
        "9. 10h",
        "8. 12h",
        "8. 9h 5v",
        "8. 6h 9v",
        "8. 5h k 2y k 7v",
        "8. 5h 11v",
        "8. 6h 5v 3. 2v",
        "9. 6h 3v 5. v",
        "6. 13r",
        "4. c 15r",
        "3. 2c 5p 6a 6p",
        "3. c 6p 2a t 3a 7p",
        "3. c 6p 2a t 3a 7p",
        "3. 2c 3A p 5a 2g a 2p 3A",
        "3. 2c 3A 6a 2q 3a 3A",
        "3. 2c 3A 6a 2q 3a 3A",
        "3. 2c 3A 6a 2q 3a 3A",
        "3. 2c 3A a 10g 3A",
        "3. 2c 3G 6b 2s 3b 3G",
        "3. 2c 3G 6t 2s 3t 3G",
        "3. c w 2c 7t 2s 4t c",
        "2. 2c w 2c 6t c 2s 4t 2c",
        "2. c 2w 3c 4l 2c 2s 4l 2c",
        "2. c w 4c L 3l 2c 2s 4l 2c",
        "2. c w 4c L 3l 2c 2s 4l 2c",
        "2. c w 4c L 3n 2c 2s 4n 2c",
        "2. c w 4c L 3l 2c 2s 4l 2c",
        "2. 2w 4c L 3l 2c 2s 4l 2c",
        "2. w 5c L 3l 2c 2s 4l 2c",
        ". c w 5c L 3l 2c 2s 4l 3c",
        ". c w 5c L 3l 2c 2s 4l 3c",
        ". c . 4c 5f 2. s . 6f c",
        "2. c . 2c . 5f 4. 6f",
      ],
      front: [
        "",
        "12. 4h",
        "10. 8h",
        "9. 10h",
        "8. 12h",
        "8. 4h 4v 4h",
        "8. 2h 8v 2h",
        "8. h k 2y k 2v k 2y k h",
        "8. 2h 8v 2h",
        "9. 3h 4v 3h",
        "10. 3h 2v 3h",
        "6. 13r",
        "4. c 15r",
        "3. 2c 5p 6a 6p",
        "3. c 6p 2a t 3a 7p",
        "3. c 6p 2a t 3a 7p",
        "3. 2c 3A p 5a 2g a 2p 3A",
        "3. 2c 3A 6a 2q 3a 3A",
        "3. 2c 3A 6a 2q 3a 3A",
        "3. 2c 3A 6a 2q 3a 3A",
        "3. 2c 3A a 10g 3A",
        "3. 2c 3G 6b 2s 3b 3G",
        "3. 2c 3G 6t 2s 3t 3G",
        "3. c w 2c 7t 2s 4t c",
        "2. 2c w 2c 6t c 2s 4t 2c",
        "2. c 2w 3c 4l 2c 2s 4l 2c",
        "2. c w 4c L 3l 2c 2s 4l 2c",
        "2. c w 4c L 3l 2c 2s 4l 2c",
        "2. c w 4c L 3n 2c 2s 4n 2c",
        "2. c w 4c L 3l 2c 2s 4l 2c",
        "2. 2w 4c L 3l 2c 2s 4l 2c",
        "2. w 5c L 3l 2c 2s 4l 2c",
        ". c w 5c L 3l 2c 2s 4l 3c",
        ". c w 5c L 3l 2c 2s 4l 3c",
        ". c . 4c 5f 2. s . 6f c",
        "2. c . 2c . 5f 4. 6f",
      ],
    },
  },
  {
    id: "pyromancer", name: "Ash Pyromancer", species: "Bearded vulture", waist: 21,
    regions: {
      u: "rustD", o: "rust", v: { ramp: "rustD", tone: 0 }, w: "cream", k: flat("#1e1a1e"), e: flat("#e8463c"), B: "bone", A: "pyroS",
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
    // His other views: "bare", the flame let go out and the burning arm hanging at his side, and "front",
    // the hood turned to you: both red eyes over the beak and its black beard. A view takes no marks, so
    // the robe's folds are drawn into them.
    views: {
      bare: [
        "",
        "11. 5u",
        "9. 9u",
        "8. 11u",
        "7. 9u 4w",
        "7. 8u 6w",
        "7. 7u 2w k e k 2w",
        "7. 7u 3w 3k 3B",
        "7. 7u 3w k 5B",
        "7. 6u 4w 2d 2. 2B",
        "7. 6u 3w 3d",
        "6. 9u 2d u",
        "5. 12u d 2u",
        "4. 3u 6o v 8o",
        "4. 2u 6o 2v 5o 3A",
        "4. 3a 5o v 2o 2z 2o 3A",
        "4. 3a 5o v 2z 4o 3A",
        "4. 3a 4o z v 6o 3A",
        "4. 3a 2o 2z 2v 6o 3A",
        "4. 3a 4o v 7o 3A",
        "5. 2n 4o v 7o 3A",
        "6. 14L 2n",
        "6. 4o v 4o 2i 3o",
        "5. 5o v 4o 2i 2o v",
        "5. 4o 2v 4o 2i 2o 2v",
        "5. 4o v 5o 2i 3o v",
        "4. 5o v 5o 2i 3o v",
        "4. 5o v 5o 2i 3o 2v",
        "4. 4o 2v 5o 2i 4o v",
        "3. 5o v 6o 3i 3o v o",
        "3. 5o v 6o 3i 3o v o",
        "3. 5o v 6o 3i 3o 2v o",
        "2. 5o 2v 6o 3i 4o v o",
        "2. 5o v 7o 3i 4o v o",
        "2. 3o . o v 7o 3i 3o . 3o",
        "6. 4f 3. 5f",
      ],
      front: [
        "",
        "11. 5u",
        "9. 9u",
        "8. 11u",
        "7. 4u 6w 4u",
        "7. 3u 8w 3u",
        "7. 3u w k e 2w e k w 3u",
        "7. 3u 3w 2B 3w 3u",
        "7. 4u 2w 2B 2w 4u",
        "7. 4u w d 2B d w 4u",
        "7. 5u 5d 4u",
        "6. 8u 3d 3u",
        "5. 16u",
        "4. 3u 6o v 8o",
        "4. 2u 6o 2v 5o 3A",
        "4. 3a 5o v 2o 2z 2o 3A",
        "4. 3a 5o v 2z 4o 3A",
        "4. 3a 4o z v 6o 3A",
        "4. 3a 2o 2z 2v 6o 3A",
        "4. 3a 4o v 7o 3A",
        "5. 2n 4o v 7o 3A",
        "6. 14L 2n",
        "6. 4o v 4o 2i 3o",
        "5. 5o v 4o 2i 2o v",
        "5. 4o 2v 4o 2i 2o 2v",
        "5. 4o v 5o 2i 3o v",
        "4. 5o v 5o 2i 3o v",
        "4. 5o v 5o 2i 3o 2v",
        "4. 4o 2v 5o 2i 4o v",
        "3. 5o v 6o 3i 3o v o",
        "3. 5o v 6o 3i 3o v o",
        "3. 5o v 6o 3i 3o 2v o",
        "2. 5o 2v 6o 3i 4o v o",
        "2. 5o v 7o 3i 4o v o",
        "2. 3o . o v 7o 3i 3o . 3o",
        "6. 4f 3. 5f",
      ],
    },
  },
  {
    id: "hunter", name: "Dusk Hunter", species: "Turkey vulture", waist: 22,
    // The black wolf of dusk worn whole: its head is his hood (ears, ember eyes, the long muzzle and its
    // fangs over his brow), its pelt his cape to the ground. His red head looks out from under the jaw.
    // Hand-shaded, light from the upper left, so every region is a flat colour.
    regions: {
      a: flat("#08080c"), b: flat("#12121c"), c: flat("#1c1e2c"), d: flat("#282e44"), e: flat("#3c4662"), f: flat("#6a7898"), g: flat("#b4c0d8"),
      y: flat("#ff9a2a"), Y: flat("#ffe08a"),
      n: flat("#08080c"),
      v: flat("#ece4cc"),
      J: flat("#5e1a22"),
      R: flat("#6a1a1c"), r: flat("#a82c28"), s: flat("#d4564a"), t: flat("#ea7a60"),
      k: flat("#120e10"), w: flat("#f2e8d0"),
      B: flat("#ece2c6"), p: flat("#bcae8c"), q: flat("#7e7460"), Q: flat("#4a141c"), V: flat("#701e28"), A: flat("#963038"), E: flat("#b8504e"),
      o: flat("#e8dcc0"), O: flat("#9a8e70"),
      z: flat("#d0a64a"),
      L: flat("#2a1a12"), M: flat("#4a3020"), N: flat("#6e4a30"), P: flat("#946a44"),
      T: flat("#16151c"), U: flat("#24232e"),
      h: flat("#7a6440"), H: flat("#b0945a"),
      u: flat("#701e28"), l: flat("#963038"), m: flat("#b8504e"),
      C: flat("#4a3020"), D: flat("#6e4a30"), F: flat("#946a44"), i: flat("#701e28"), j: flat("#963038"),
      x: flat("#7a5432"), X: flat("#4a301c"), S: flat("#7d8796"), Z: flat("#bcc6d2"), W: flat("#eef3f7"),
    },
    rows: [
      "10. e 10. W 2Z",
      "6. d 2. e f d 11. 2Z S",
      "6. d J . e J f d 11. Z S",
      "5. c d J e f J 2f d 11. Z S",
      "4. c d 4e 5f e 9. Z S",
      "3. c d 5e 6f 5e c 2. Z S",
      "3. c d 2e 3d 2e 9f e 2Z S",
      "2. b c d 2e d y Y 11e 2S X n",
      "2. b c 10d 8c i j i",
      "2. b c 2d 2a n v 7n v 4n . i",
      "2. b c 2d a R r s 2t s 2B p . v 5. j",
      "2. b c 2d a R 2r w k r 4B p 5. x",
      "2. b c 2d a 2R 4r p 3B p q 4. x",
      "2. b c 2d a . 2R 2r 4. 2q 5. x",
      "2. b c 3d 2. 2R r 11. x",
      ". a b c 2d g f g f g f g f g f 7. X",
      ". a b c 2d Q 2V A E A V M l 2m 6. x",
      ". a b c 2d Q 2V A E A M N 2l 3m 4. x",
      ". a b c 2d Q 3V A o O 2V u 2l 3m 2. x",
      ". a b c 2d Q 3V M 2O V 3Q u 2l 2m D F D",
      ". a b c 2d Q 2V M N 3V 3Q 2. u 2l C D C",
      ". a b c 2d Q V M N A 3V 3Q 5. 3C",
      ". a b c 2d 4L P 6L 6. x",
      ". a b c 2d Q 2V 2A 3V 3Q 6. x",
      ". a b c 2d Q 2V A 5V 3Q 5. x",
      ". a b c 2d Q 2V A 6V 2Q 5. X",
      "a b c 3d Q V 2A 6V 3Q 4. x",
      "a b c 3d g f g f g . g f g f g f 5. x",
      "b c d e 2d 2. 2U T 2. 2U T 7. x",
      "b c d . e d 2. H h H 2. H h H 7. x",
      ". b c 2. d 2. N P N 2. N P N 7. X",
      "2. b 5. H h H 2. H h H 7. x",
      "7. L M 2N 2. L M 3N 5. x",
      "6. 2L M 2N 2. 2L M 3N 4. x",
      "6. 5L 2. 6L 4. S",
    ],
    // "bare": the glaive put away and the near arm hanging; "front": the hood turned to you, both ember
    // eyes over the muzzle, his face under it, both arms hanging.
    views: {
      bare: [
        "10. e",
        "6. d 2. e f d",
        "6. d J . e J f d",
        "5. c d J e f J 2f d",
        "4. c d 4e 5f e",
        "3. c d 5e 6f 5e c",
        "3. c d 2e 3d 2e 9f 2e n",
        "2. b c d 2e d y Y 13e 2n",
        "2. b c 10d 9c 2n",
        "2. b c 2d 2a n v 7n v 4n",
        "2. b c 2d a R r s 2t s 2B p . v",
        "2. b c 2d a R 2r w k r 4B p",
        "2. b c 2d a 2R 4r p 3B p q",
        "2. b c 2d a . 2R 2r 4. 2q",
        "2. b c 3d 2. 2R r",
        ". a b c 2d g f g f g f g f g f",
        ". a b c 2d Q 2V A E A V M l 2m",
        ". a b c 2d Q 2V A E A M N l 2m",
        ". a b c 2d Q 3V A o O V u l m",
        ". a b c 2d Q 3V M 2O V u l m",
        ". a b c 2d Q 2V M N 3V u l m",
        ". a b c 2d Q V M N A 3V u l m",
        ". a b c 2d 4L P 3L u l m",
        ". a b c 2d Q 2V 2A 3V C D F",
        ". a b c 2d Q 2V A 4V C D C Q",
        ". a b c 2d Q 2V A 6V 2Q",
        "a b c 3d Q V 2A 6V 3Q",
        "a b c 3d g f g f g . g f g f g f",
        "b c d e 2d 2. 2U T 2. 2U T",
        "b c d . e d 2. H h H 2. H h H",
        ". b c 2. d 2. N P N 2. N P N",
        "2. b 5. H h H 2. H h H",
        "7. L M 2N 2. L M 3N",
        "6. 2L M 2N 2. 2L M 3N",
        "6. 5L 2. 6L",
      ],
      front: [
        "6. f 12. e",
        "6. e f 10. e d",
        "5. d J e f 8. e d J d",
        "5. d 2J 9e d 2J d",
        "5. d 5e 4f 2e 4d",
        "5. 2d e y Y d 4f d y Y 3d",
        "5. c 5d f 2g f 5d c",
        "5. c 4d e f 2g f e 4d c",
        "5. b c 3d 2e 2n 2e 3d c b",
        "5. b v 12n v b",
        "5. b v a . R 2s 2t 2s R . a v b",
        "5. b c a R w k r 2B r k w R a c b",
        "5. b c a R 3r 2B 3r R a c b",
        "5. b c . a R 2r 2p 2r R a . c b",
        "5. b c 2. a 2R 2q 2R a 2. c b",
        "5. f g f g f g f 2g f g 2f e f e",
        "5. b Q l m 3V A 3V M N 2Q b",
        "5. b Q l m 3V A 2V M N V u l b",
        "5. b l 2m 3V A V o O V Q u l b",
        "5. b l m 4V A M N 2V Q u l b",
        "5. b l m 4V M N 3V Q u l b",
        "5. b l m 3V M N 4V Q u l b",
        "5. b l m 4L P 2L z 2L u l b",
        "5. b l m 4V A 4V Q u l b",
        "5. b D F 4V A 4V Q D F b",
        "5. b C D 4V A 4V Q C D b",
        "5. b Q 5V A 6V Q b",
        "5. b . g f g f g f g f g f g f . b",
        "6. b 2. 2U T 2. 2U T 2. b",
        "9. H h H 2. H h H",
        "9. N P N 2. N P N",
        "9. H h H 2. H h H",
        "8. L M 2N 2. L M 3N",
        "7. 2L M 2N 2. 2L M 3N",
        "7. 5L 2. 6L",
      ],
    },
  },
  {
    id: "cleric", name: "Pale Sun Cleric", species: "King vulture", waist: 20,
    // A king vulture in holy orders: the bare head in its colours (plum crown, white eye in a red ring,
    // the orange caruncle over a black beak tipped red, the neck red to yellow), the grey ruff, the black
    // wings worn as a mantle down his back, a white robe under a gold tabard with the sun on it. The halo
    // rings his head. Hand-shaded, light from the upper left, so every region is a flat colour.
    regions: {
      O: flat("#f2cf6a"), o: flat("#fff1a8"),
      K: flat("#8a6aa8"), J: flat("#5a4278"), H: flat("#34264a"),
      R: flat("#a8281e"), r: flat("#d9452f"), t: flat("#f0952e"), y: flat("#f7c84a"),
      c: flat("#f7a12b"), q: flat("#c8601e"),
      e: flat("#d2302f"), w: flat("#f6f1e6"), k: flat("#120e10"),
      P: flat("#3a3240"), p: flat("#e8582f"),
      a: flat("#5a5868"), g: flat("#8e8c9e"), i: flat("#c4c2d0"),
      d: flat("#100e16"), b: flat("#24222e"), f: flat("#40405a"),
      Q: flat("#f2eee6"), V: flat("#d2ccd8"), A: flat("#a29cb2"), E: flat("#6a6480"),
      L: flat("#7a5420"), T: flat("#b8862e"), M: flat("#e0b048"), s: flat("#fff1a8"), S: flat("#ffffff"),
      z: flat("#3e2458"), Z: flat("#6a4494"), n: flat("#ffe08a"),
      u: flat("#6a6480"), l: flat("#d2ccd8"), m: flat("#f2eee6"),
      C: flat("#4a3020"), D: flat("#6e4a30"), F: flat("#946a44"),
      N: flat("#3a2618"), h: flat("#6e4a30"), G: flat("#946a44"),
      x: flat("#9a6a30"), X: flat("#5a3a1a"), j: flat("#a87a26"), v: flat("#e8b84a"), Y: flat("#fff1a8"),
    },
    rows: [
      "",
      "",
      "9. 2o 5O 5. v . v . v",
      "7. 3o . 2K 2J 3O 4. v Y v",
      "6. 2o 2. 2K 4J H 2O 2. v 2Y v j",
      "5. 2o 2. 2K 5J H q 2c 2. 2v j",
      "5. o 3. K 3J e w k H q 3c j . j . j",
      "5. O 3. 5J e J 3P 2p 2. X",
      "5. O 3. H J 2r 2t H 2P . O 2p . x",
      "5. 2O 3. R r t 2y t 2. 2O 3. x",
      "6. 2O a 4i g a 2. 2O 4. x",
      "6. a g 6i 2g a O 5. X",
      "4. d a g 2i g 2i 4g 2a 5. x",
      "3. d 2b 2a g a g a g l 2m A E 5. x",
      "2. d 3b 2f 2V M T s l 3m E 5. x",
      "2. d 2b f Q 3V M s S u l 3m 5. x",
      "2. d 2b f Q 3V M T s T u 2l 3m 3. X",
      ". d 3b f Q 3V M 4T L u 2l 3m . x",
      ". d 2b f 5V M 4T L A E 2u 2l D F D",
      ". d 2b f 5V M 4T L A 2E 3. C D C",
      ". d 3b f 2Z 3z Z n Z 4z E 3. 3C",
      ". d 2b f 2V Q 2V M 4T L 2A 2E 3. X",
      "d 3b f V Q 3V M 4T L 2A 2E 3. x",
      "d 2b f 2V Q 3V M 4T L 2A 2E 3. x",
      "d 3b f 2Q 3V M 4T L V A 2E 3. x",
      "d 2b f V Q 4V M 4T L V A 3E 2. x",
      "d 3b f Q 4V M 4T L V 2A 2E 2. X",
      "d 2b f V Q 4V M 4T L 2V A 2E 2. x",
      "d b f b f Q 4V M 4T L 2V A 3E . x",
      "d E b V f 5V M 4T L 2V 2A 2E . x",
      "E 2A V Q 5V M 4T L 3V A 2E . x",
      "E A 2V Q 5V M 4T L 3V A 3E X",
      "L M T M T M T M T 2M 4T L T M T M T M L x",
      "6. N h G 5. N h 2G 5. x",
      "5. 2N 2h G 3. 2N 2h 2G 4. x",
      "5. 5N 3. 6N 4. x",
    ],
    // "bare": the mace put away and the near arm hanging; "front": turned to you, both eyes either side of
    // the beak, the mantle showing at both sides, both arms hanging.
    views: {
      bare: [
        "",
        "",
        "9. 2o 5O",
        "7. 3o . 2K 2J 3O",
        "6. 2o 2. 2K 4J H 2O",
        "5. 2o 2. 2K 5J H q 2c",
        "5. o 3. K 3J e w k H q 3c",
        "5. O 3. 5J e J 3P 2p",
        "5. O 3. H J 2r 2t H 2P . O 2p",
        "5. 2O 3. R r t 2y t 2. 2O",
        "6. 2O a 4i g a 2. 2O",
        "6. a g 6i 2g a O",
        "4. d a g 2i g 2i 4g 2a",
        "3. d 2b 2a g a g a g l 2m A E",
        "2. d 3b 2f 2V M T s l 2m A E",
        "2. d 2b f Q 3V M s S u l m A E",
        "2. d 2b f Q 3V M T s u l m A 2E",
        ". d 3b f Q 3V M 2T u l m A 2E",
        ". d 2b f 5V M 2T u l m A 2E",
        ". d 2b f 5V M 2T u l m A 2E",
        ". d 3b f 2Z 3z Z n u l m 2z E",
        ". d 2b f 2V Q 2V M 2T C D F 2A 2E",
        "d 3b f V Q 3V M 2T C D C 2A 2E",
        "d 2b f 2V Q 3V M 4T L 2A 2E",
        "d 3b f 2Q 3V M 4T L V A 2E",
        "d 2b f V Q 4V M 4T L V A 3E",
        "d 3b f Q 4V M 4T L V 2A 2E",
        "d 2b f V Q 4V M 4T L 2V A 2E",
        "d b f b f Q 4V M 4T L 2V A 3E",
        "d E b V f 5V M 4T L 2V 2A 2E",
        "E 2A V Q 5V M 4T L 3V A 2E",
        "E A 2V Q 5V M 4T L 3V A 3E",
        "L M T M T M T M T 2M 4T L T M T M T M L",
        "6. N h G 5. N h 2G",
        "5. 2N 2h G 3. 2N 2h 2G",
        "5. 5N 3. 6N",
      ],
      front: [
        "",
        "",
        "10. 2o 6O",
        "8. 3o . 2K 2J . 3O",
        "7. 2o . 3K 4J H . 2O",
        "6. o 2. 2K 7J H 2. O",
        "6. o 2. K 2J q 2c q 2J H 2. O",
        "6. O 2. J e w k 2P k w e H 2. 2O",
        "6. O 2. H r 2J 2P 2J r H 2. O",
        "6. O 3. R r t 2p t r R 3. O",
        "7. 2O a 8i g a O",
        "7. a g 8i 4g a",
        "6. 2a g 2i g 3i g i 4g 2a",
        "6. d a m l u g a g a g a 2l u 2a",
        "6. d b m l u M 4T L 2l u b d",
        "6. d b m l u M T 2s T L 2l u b d",
        "6. d b m l u M s 2S s L 2l u b d",
        "5. d b A m l u M T 2s T L 2l u E b d",
        "5. d b A m l u M 4T L 2l u E b d",
        "5. d b A m l u M 4T L 2l u E b d",
        "5. d b A F D C 2n 2Z 2z D 2C E b d",
        "4. d b A V D 2C M 4T L 3C A E b d",
        "4. d b A V Q 2V M 4T L 3V A E b d",
        "4. d b A V Q 2V M 4T L 3V A E b d",
        "4. d b A V Q 2V M 4T L 3V A E b d",
        "3. d b A V Q 3V M 4T L 4V A E b d",
        "3. d b A V Q 3V M 4T L 4V A E b d",
        "3. d b A V Q 3V M 4T L 4V A E b d",
        "3. d b A V Q 3V M 4T L 4V A E b d",
        "2. d b A V Q 4V M 4T L 5V A E b d",
        "2. d b A V Q 4V M 4T L 5V A E b d",
        "2. A V A V Q 4V M 4T L 5V A 3E",
        "2. T M T M T M T M 6T L M T M T M T M T M",
        "7. N h G 5. N h 2G",
        "6. 2N 2h G 3. 2N 2h 2G",
        "6. 5N 3. 6N",
      ],
    },
  },
  {
    id: "sentinel", name: "Ossuary Sentinel", species: "Andean condor", waist: 33,
    // An Andean condor standing his watch: the bare dark head with its red comb, the ivory hooked beak,
    // the white ruff and the white band of the wing down his back, the black robe; the tower shield with
    // the skull on it in his near hand, the spear in the far one. Hand-shaded, light from the upper left,
    // so every region is a flat colour.
    regions: {
      k: flat("#7a1a24"), K: flat("#b03440"), w: flat("#f2f2f6"),
      h: flat("#4a3238"), H: flat("#7a5a60"), j: flat("#a08084"),
      e: flat("#ff5a3c"),
      D: flat("#6a5a60"), B: flat("#e8dcc0"), b: flat("#b0a488"),
      W: flat("#c4c4d0"), g: flat("#8a8a9a"),
      c: flat("#14121a"), a: flat("#24222e"), A: flat("#3a3848"), V: flat("#52506a"),
      s: flat("#2a2a36"), S: flat("#3e3e50"), T: flat("#5a5a70"), t: flat("#e0d6bc"), q: flat("#a39a80"), Q: flat("#f2ecdc"), n: flat("#1a1418"),
      x: flat("#86603a"), X: flat("#5a3a22"), p: flat("#7d8796"), P: flat("#cfd6e0"), z: flat("#eef3f7"),
      L: flat("#3a2618"), M: flat("#5e4024"),
      u: flat("#52506a"), l: flat("#6a6884"), m: flat("#8a88a4"),
      C: flat("#3a2a20"), F: flat("#6e4a30"),
    },
    rows: [
      "6. z",
      "5. z P p 4. 2k K k",
      "5. z P p 3. h 2k 2K 2k",
      "6. p 3. h j 2H k 2K 2k",
      "6. X 2. h j 4H 2h 2k D",
      "6. x 2. h 5H w e h D 2B",
      "6. X 2. h 4H 4h D 3B",
      "6. x 3. h 3H 4h . b B b",
      "6. x 4. h 2H 3h 3. b",
      "6. x 4. W 5w W",
      "6. x 2. g W 7w W g",
      "4. c V x V 7A w W 2w W g",
      "4. V A X 7A Q 11t Q",
      "3. V u l m a 6A t 11T q",
      "3. c u l m 7A t T 7S 3s q",
      "3. c u l m a 6A t T 7S 3s q",
      "3. c u l m a 6A t T 2S 4Q S 3s q",
      "3. c W C F C 6A t T S 6Q 3s q",
      "3. c g 3C 6A t T S Q n 2Q n Q 3s q",
      "3. c W g x a 6A t T S Q n 2Q n Q 3s q",
      "3. c W a x a 6A t T S 6Q 3s q",
      "3. c g a x 7A t T 2S Q 2n Q S 3s q",
      "3. c W g x a 6A t T 2S Q n Q n S 3s q",
      "3. c W a x a 6A t T 3S 2Q 2S 3s q",
      "2. c q 2t X 2t q 2t q 2t T 7S 3s q",
      "2. c a W g x a 6A t T 7S 3s q",
      "2. c a W a x a 6A t T 7S 3s q",
      "2. c a g a x a 6A t T 7S 3s q",
      "2. c a W g x 7A t T 7S 3s q",
      "2. c 3a x a 6A t T 10s q",
      "2. c 2a A X a 6A t T 10s q",
      "2. c a A a x a 6A t T 10s q",
      "2. c 3a x a 6A Q 11q Q",
      "6. 2L 2M L 4. 2L 2M",
      "6. 2L 4M 3. 2L 3M",
      "6. 6L 3. 5L",
    ],
    // "bare": the spear put away and the far arm hanging; "front": turned to you, the shield before him,
    // both eyes either side of the beak, the spear drawn by the clips.
    views: {
      bare: [
        "",
        "12. 2k K k",
        "11. h 2k 2K 2k",
        "10. h j 2H k 2K 2k",
        "9. h j 4H 2h 2k D",
        "9. h 5H w e h D 2B",
        "9. h 4H 4h D 3B",
        "10. h 3H 4h . b B b",
        "11. h 2H 3h 3. b",
        "11. W 5w W",
        "9. g W 7w W g",
        "4. c V a V 7A w W 2w W g",
        "4. V A a 7A Q 11t Q",
        "3. V W a u l m 5A t 11T q",
        "3. c W a u l m 5A t T 7S 3s q",
        "3. c g a u l m 5A t T 7S 3s q",
        "3. c W a u l m 5A t T 2S 4Q S 3s q",
        "3. c W a u l m 5A t T S 6Q 3s q",
        "3. c g a u l m 5A t T S Q n 2Q n Q 3s q",
        "3. c W g u l m 5A t T S Q n 2Q n Q 3s q",
        "3. c W a C F C 5A t T S 6Q 3s q",
        "3. c g a 3C 5A t T 2S Q 2n Q S 3s q",
        "3. c W g 2a 6A t T 2S Q n Q n S 3s q",
        "3. c W 3a 6A t T 3S 2Q 2S 3s q",
        "2. c q g t a 2t q 2t q 2t T 7S 3s q",
        "2. c a W g 2a 6A t T 7S 3s q",
        "2. c a W 3a 6A t T 7S 3s q",
        "2. c a g 3a 6A t T 7S 3s q",
        "2. c a W g a 7A t T 7S 3s q",
        "2. c 5a 6A t T 10s q",
        "2. c 2a A 2a 6A t T 10s q",
        "2. c a A 3a 6A t T 10s q",
        "2. c 5a 6A Q 11q Q",
        "6. 2L 2M L 4. 2L 2M",
        "6. 2L 4M 3. 2L 3M",
        "6. 6L 3. 5L",
      ],
      front: [
        "",
        "13. k K 2k",
        "12. h k K 2k h",
        "11. h j k K 2k H h",
        "10. h j 2H 2k 2h H h",
        "10. h 3H 6h",
        "10. h H e H 2k h e 2h",
        "10. h H h D 2B D 3h",
        "11. 2h D 2B D 2h",
        "8. g W 5w 5W 2g",
        "6. g W 2w W 2w W w W g 2W g 2W 2g",
        "5. g W 3w W 3w W g 3W g 3W 2g",
        "4. 3V A 15a 3A",
        "3. m l u 2A 16a u 2l",
        "2. V m l u a A 7a 10t q l A",
        "3. m l u A 8a t 9T q l",
        "3. m l u A 8a t T 6S 2s q l",
        "3. m l u A 8a t T 6S 2s q l",
        "3. m l u A 8a t T S 4Q S 2s q l",
        "3. m l u A 8a t T 6Q 2s q l",
        "3. F 2C A 8a t T Q n 2Q n Q 2s q C",
        "3. 3C A 8a t T Q n 2Q n Q 2s q C",
        "3. c a 2A 8a t T 6Q 2s q c",
        "3. c a 2A 8a t T S Q 2n Q S 2s q c",
        "3. c 2t q 2t q 2t q 3t T S Q n Q n S 2s q c",
        "3. c a 2A 8a t T 2S 2Q 2S 2s q c",
        "2. c a 2A 9a t T 6S 2s q a c",
        "2. c a 2A 9a t T 6S 2s q a c",
        "2. c a 2A 9a t T 6S 2s q a c",
        "2. c a 2A 9a t T 6S 2s q a c",
        "2. c a 2A 9a t T 8s q a c",
        "2. c a 2A 9a t T 8s q a c",
        "2. c a 2A 9a t T 8s q a c",
        "6. 2L 2M L 4. 11q",
        "5. 2L 4M 8. 6L",
        "5. 6L 8. 6L",
      ],
    },
  },
  {
    // A star-reader in a pointed cowl, the cinereous vulture's dark head in its silver-rimmed opening, a
    // capelet trimmed in silver over a robe sewn with stars, a little astrolabe at the belt; his staff a
    // crescent cradling a star. Hand-shaded, light from the upper left, so every region is a flat colour.
    id: "astromancer", name: "Vesper Astromancer", species: "Cinereous vulture", waist: 20,
    regions: {
      // the cowl, the star on its tip
      d: flat("#0c1030"), c: flat("#1a2456"), C: flat("#2a3a80"), Q: flat("#4a62b4"), S: flat("#cfe4ff"),
      // the cinereous vulture's head: brown down, mauve-blue skin, the cere, the heavy beak, the eye
      g: flat("#2e2620"), G: flat("#4a3e36"), f: flat("#4e4458"), h: flat("#6e6480"), P: flat("#a8b0e0"), k: flat("#1e1a1c"), K: flat("#4a4248"), e: flat("#120c0c"),
      // the back cape and the capelet
      A: flat("#0a0e26"), a: flat("#141a42"), z: flat("#24306a"),
      // the robe's folds
      R: flat("#18184a"), r: flat("#24266a"), o: flat("#33368c"), v: flat("#4a4eaa"),
      // belt, buckle, the silver braid and trim
      b: flat("#4a2e1e"), B: flat("#7e5636"), t: flat("#8a96ac"), T: flat("#c4cede"),
      // the staff: the crescent, the star in it, the wood
      m: flat("#8a96ac"), M: flat("#dfe8f6"), O: flat("#7cc4ff"), W: flat("#ffffff"), x: flat("#4e3420"), X: flat("#86603a"),
      // the sleeve, its silver cuff, the hand
      i: flat("#8a96ac"), I: flat("#c4cede"), u: flat("#1e2a5e"), w: flat("#2e3f86"), y: flat("#4a62b4"), n: flat("#5a3a26"), N: flat("#8a603c"),
      // boots
      l: flat("#1c1a24"), L: flat("#3a3846"),
    },
    lamp: { x: 25, y: 3, r: 12, c: "#7cc4ff" },
    flicker: { O: "#a8d8ff", W: "#dff0ff" },
    rows: [
      "2. S",
      "2. Q C 18. M 5. m",
      "3. Q C c 16. M 2. O 2. m",
      "4. Q C 2c 14. M . O W O . m",
      "5. Q C 3c 13. M . O . m",
      "6. 2Q C 3c d 11. M 2m",
      "5. Q 2C 6T d 10. x",
      "5. Q C T d G 3h 2f 10. x",
      "5. Q C T g f h e 2f P K k 8. x",
      "5. Q C T g f h 2f P K 3k 7. x",
      "5. Q C c T g 3f 2. k 9. X",
      "4. Q C 2c d T g G g 2c 10. x",
      "3. Q C 11c d 8. x",
      "2. Q C 12c 2d 7. x",
      "2. A a z 2C 8c 6y 2I 2. x",
      "2. A a z C 9c 6w i I N 2n",
      "2. A a z t T t T S t T t T t 6u i I 3n",
      "2. A 2a o 4r R v o 2r R 5u 4. x",
      "2. A 2a o 4r R v o 2r R 3u 6. x",
      "2. A 2a o 4r R v o 3r R v 7. x",
      "2. 2n A o 2r B b B b T b B b B v 7. X",
      "3. N n o 4r R v m 3r R v 7. x",
      "4. o 4r R v m O m r R v o 7. x",
      "4. o 4r R S o m 2r R v o 7. x",
      "3. o 4r R v o 3r R v o R 7. x",
      "3. o 5r R v o 3r S v o R 6. X",
      "3. o 5r R v o 3r R v o R 6. x",
      "2. o 2r S 2r R v o 3r R v o r R 6. x",
      "2. o 5r R v o 3r R v o r R 6. x",
      "2. o 6r R v o 3r R v o R 6. x",
      "2. o 6r R v o S 2r R v o r R 5. X",
      ". o 6r R v o 3r R v o 2r R 5. x",
      ". o 6r R v o 3r R v o 2r R 5. x",
      ". 2t T 2t T 2t T 2t T 2t T 2t T t 5. x",
      "4. l L 2l 3. l L 2l 10. x",
      "3. l L 3l 2. l L 4l 9. X",
    ],
    // "bare": the staff put away and the near arm hanging; "front": turned to you, both eyes either side
    // of the beak, both arms hanging (the clips draw the staff).
    views: {
      bare: [
        "2. S",
        "2. Q C",
        "3. Q C c",
        "4. Q C 2c",
        "5. Q C 3c",
        "6. 2Q C 3c d",
        "5. Q 2C 6T d",
        "5. Q C T d G 3h 2f",
        "5. Q C T g f h e 2f P K k",
        "5. Q C T g f h 2f P K 3k",
        "5. Q C c T g 3f 2. k",
        "4. Q C 2c d T g G g 2c",
        "3. Q C 11c d",
        "2. Q C 12c 2d",
        "2. A a z 2C 7c y 2w c",
        "2. A a z C 8c y 2w u",
        "2. A a z t T t T S t T t T y 2w u",
        "2. A 2a o 4r R v o r y 2w u",
        "2. A 2a o 4r R v o r y 2w u",
        "2. A 2a o 4r R v o r y 2w u",
        "2. 2n A o 2r B b B b T b y 2w u",
        "3. N n o 4r R v m r I i I i",
        "4. o 4r R v m O m r N n o",
        "4. o 4r R S o m 2r 2n o",
        "3. o 4r R v o 3r R v o R",
        "3. o 5r R v o 3r S v o R",
        "3. o 5r R v o 3r R v o R",
        "2. o 2r S 2r R v o 3r R v o r R",
        "2. o 5r R v o 3r R v o r R",
        "2. o 6r R v o 3r R v o R",
        "2. o 6r R v o S 2r R v o r R",
        ". o 6r R v o 3r R v o 2r R",
        ". o 6r R v o 3r R v o 2r R",
        ". 2t T 2t T 2t T 2t T 2t",
        "4. l L 2l 3. l L 2l",
        "3. l L 3l 2. l L 4l",
      ],
      front: [
        "12. S",
        "13. Q C",
        "14. Q C",
        "13. Q C c C",
        "12. Q C 3c C",
        "10. Q C 7c C",
        "9. Q c 4T 4t c C",
        "8. Q C T G 2h 4f g t c C",
        "8. Q C T g h e 2f e f g t c C",
        "8. Q C T g 2f 2P 2f g t c C",
        "8. Q C T g f h 2K 2f g t c C",
        "7. Q C c d T g G 2k 2g t d 2c C",
        "6. Q C 4c d g 2k g d 5c C",
        "5. Q C 17c C",
        "3. y 2w C 17c 2u w",
        "3. y 2w u 16c 3u w",
        "3. y 2w u t T t T t T t 2S 7t 3u w",
        "3. y 2w u o 2r R v o 5r o R 3r 3u w",
        "3. y 2w u o 2r R v o 5r o R 3r 3u w",
        "3. y 2w u o 2r R v o 5r o R 3r 3u w",
        "3. y 2w u b B b B b B b T t b B b B b B b 3u w",
        "3. I i I i o 2r R v o r 2m 2r o R 3r i I i I",
        "4. N n o 2r R v o r m 2O m 2r o R 3r 2n",
        "4. 2n o 3r R v o r 2m 2r o R 4r 2n",
        "6. o 2r S R v o 5r o R S 3r",
        "5. o 3r R v o 7r o R 4r",
        "5. o 3r R v o 7r o R 4r",
        "5. o 3r R v o 7r o R 4r",
        "5. o 3r R v o 7r o R 4r",
        "4. o r S 2r R v o 7r o R 2r S 2r",
        "4. o 4r R v S 6r S o R 5r",
        "4. o 4r R v o 7r o R 5r",
        "4. o 4r R v o 7r o R 5r",
        "4. 2t T 2t T 2t T 13t",
        "8. l L 2l 6. 4l",
        "8. l L 3l 4. 5l",
      ],
    },
  },
  // Era II, the Brutes: the biggest species in the flock, drawn to fill the whole tile.
  {
    // A giant of the California condor at his full size (Era II is bigger than Era I): a bare head with
    // its comb over a black ruff, stone pauldrons with thunder runes, a harness crossed on the chest
    // under a thunder medallion, the wild bird's red wing tag, stone gauntlets, feathered thighs.
    id: "colossus", name: "Thunderfist Colossus", species: "California condor", waist: 32, era: 2, size: [40, 48], k: 4 / 3,
    regions: {
      B: "black", D: flat("#1e1d24"), R: { ramp: "black", tone: 3 }, d: "black", w: "ash", T: flat("#e94b3c"), t: flat("#f5f5f5"),
      X: flat("#34333d"), V: flat("#26252d"), Y: flat("#45444f"),
      h: { ramp: "cHead", tone: 3 }, H: "cHead", n: { ramp: "cHead", tone: 0 }, r: flat("#8a2418"), j: flat("#c8463a"),
      e: flat("#2a0a0a"), E: flat("#ffe6c8"), p: "pBeak",
      g: "stone", G: { ramp: "stone", tone: 0 }, a: { ramp: "stone", tone: 3 }, s: "stone", c: "copper", o: "copper",
      y: flat("#ffd25a"), b: "leather", z: "copper", l: "legsG", L: { ramp: "legsG", tone: 0 }, k: "beak", K: flat("#2a262a"),
      f: { ramp: "black", tone: 3 }, u: { ramp: "copper", tone: 1 }, q: flat("#d8ccb0"), Q: flat("#e0985a"),
    },
    marks: [[10, 12, 19, 30, "b"], [29, 12, 20, 30, "b"], [9, 23, 12, 24, "D"], [30, 23, 27, 24, "D"], [14, 27, 17, 28, "D"], [25, 27, 22, 28, "D"]],
    rows: [
      "18. r 2j r", "16. 8h", "15. h n 6H n h", "5. g 8. h n 8H n h 8. g", "5. a 8. 2H e E 4H E e 2H 8. a", "4. 3g 7. n 4H 2p 4H n 7. 3g", "2. 2a g 2Q 3g 2. 2D . n 2H 4p 2H n . 2D 2. 2a g 2Q 3g", ". a 2g 2Q G 4g . D Y D V 2n 4p 2n V D Y D . a 3g G 2Q 3g", "3g 4Q 5g c D Y 3V 4p 3V Y D c 5g 4Q 3g", "3g G g Q g G 3g c X 6V 2p 7V c 3g G g Q g G 3g", "4g Q 3g a 2g c X 15V c 2g a 3g Q 4g", "3G Q 7G c X 15V c 7G Q 3G", ". 10c . X 15V . 10c", ". 2T B 2w . X Y 2X 2Y 2V 2Y 2V 2Y 2V 2Y 2V Y V 2D V D . 2w 3B", ". T t B 2w . 2X 2Y 2X 2Y 2V 2Y 2V 2Y 2V 2Y V D 2V 2D . 2w 3B", ". 2T B 2w . 2X R X R X 2V R V R 9V R D R 3D . 2w 3B", ". 3B 2w . 3X R 2X 3V R V 4o 6V R 4D . 2w 3B", ". 3B 2w . 3X Y 2X 2Y 2V o s y 2s o 2V 2Y V D 2V 2D . 2w 3B", ". 3B 2w . 4X 2Y 2V 2Y o 2s y s o 2Y 2V Y V 2D 2V . 2w 3B", "2. 2B 2w 2. 4X R V R 2V o s y 2s o V R V R V 4D 2. 2w 2B", ". 2c z 3c 2. 4X R 3V o 2s y s o 2V R 2V 3D 2. 3c z 2c", ". g G 3g G g . 2X 2Y 2V 2Y V 4o V 2Y 2V Y V 2D . g G 3g G g", "8g . 2Y 2X 2Y 2V 2Y 2V 2Y 2V 2Y V D 2V . 8g", "8g . D X D X 2V D V D 3V D V D 3V 4D . 8g", "8g a . D 2X 3V D 5V D 5V 2D . a 8g", "8g a . Y 2X 2Y 2V 2Y 2V 2Y 2V 2Y V D V . a 8g", "2a G 2a G 2a g . X 2Y 2V 2Y 2V 2Y 2V 2Y 2V Y V D . g 2a G 2a G 2a", "2g G 2g G 3g . 2X D V D 3V D V D 3V D V D V 2D . 3g G 2g G 2g", "2g G 2g G 3g . 3X D 5V D 5V D 2V 2D . 3g G 2g G 2g", "2g G 2g G 2g 2. X 2Y 2V 2Y 2V 2Y 2V 2Y 2V Y V D 2. 2g G 2g G 2g", ". 7G 2. Y 2X 2Y 2V 2Y 2V 2Y 2V 2Y V D V 2. 7G", "10. 2b o 2b o 8b o 2b o 2b", "10. 8b 4z 8b", "9. 4s o 12b o 4s", "9. 5s 12b 5s", "10. 3s o 12b o 3s", "10. 6d . 6b . 6d", "9. 2d f d f d f . 6b . d f d f d f d", "9. 3d f d f d 2. 4b 2. 2d f d f 2d", "10. 6d 8. 6d", "11. 5u 8. 5u", "11. l L 3l 8. 3l L l", "11. 5l 8. 5l", "11. l L 3l 8. 3l L l", "11. 5l 8. 5l", "9. 7k 8. 7k", "8. 9k 6. 9k", "8. q . q . q 2. 2K 6. 2K 2. q . q . q",
    ],
    // In profile, facing right: the clips that move him across the ground turn him with side: 1.
    side: [
      "19. 4r", "18. 6h", "17. H 6h 2H", "17. 5H E e 2H", "12. g 4. 8H 3p", "11. 3g 3. 8H 4p", "9. 3g G 3g 2. 8n 3p", "8. 6g 2Q 3g 6n g G . p", "7. 3g G 2g 2Q G 4g B D 3B 2G", "7. 4g G 4Q G 3g 2B D 2B D G", "7. g a 5g Q 3g a g 4B D B G", "7. 6g Q 6g 6B G", "8. 4c Q 7c 2V 2b 2V D", "10. 2B 2w 2X 2T 2V 2Y V 2b Y D", "8. 4B 2w 2Y T t 2Y 2V Y 2b 3V D", "8. 4B 2w 2X 2T 6V 2b 4D", "7. 5B 2w 3X 7V 2b 3D 2o", "7. 5B 2w X Y X V 2Y 2V 2Y V 2b V D o s", "7. 2B R 2B 2w 2X 2Y 2V 2Y 2V 2Y 2b V o y", "7. B D B D B 2w 3X 9V 2b D o y", "7. 4B 2c o 5c o 2c 4V D 2b o s c", "7. 4B . 9a g . V 2Y D 2b 2o G", "7. 4B G 8g 3a Y 4V 2b G g G", "7. 3B R G 9g 2a 3V 4D G g G", "7. 2B D B G 2g o 6g 2a 3V 2D R D G g G", "7. 4B G 9g 2a Y 4V 2D 2G D", "7. 4B G 7g G 3g V 2Y R D V 4G", "7. D 3B G 2g o 4g 4G 2V 4D 4G", "6. D 2B 2D G 7g G 3g 6D 4G", "6. D 4B G 7g 3G g V 2Y 2D V 3G", "5. D 5B . 10G . Y 4V D", "4. D 3B 21b", "3. D 4B 16b 4z b", "3. D 4B 4b . s o 5s o s . 6b", "2. D 5B 4b . 9s . 6b", "8. 4b 2. 7s 2. 6b", "8. 2b 14d 5b", "10. 14d 5b", "10. 14d 4b", "10. d . 11d", "12. 4u 2. 4u", "12. L 3l 2. L 3l", "12. 4l 2. 4l", "12. L 3l 2. L 3l", "12. 4l 2. 4l", "10. 18k", "9. 19k", "10. K 2. K 2. K 2. K 2. K . K 2. K",
    ],
  },
  {
    // The Himalayan vulture as a mountain, at his full size: pale down and a blue face under a bone helm
    // with argali horns curled at the sides, snow and ice on them; a buff ruff, yak-fur pauldrons under snow,
    // slate lamellar with a necklace of teeth and a bone plaque, bracers bound with rope, a wrapped belt,
    // a yak-fur skirt, wrapped boots, and a maul that is a boulder lashed to a log, snow on its top.
    id: "juggernaut", name: "Avalanche Juggernaut", species: "Himalayan vulture", waist: 32, era: 2, size: [40, 48], k: 4 / 3,
    regions: {
      G: "buff", g: { ramp: "buff", tone: 0 }, Q: "bone", O: "bone", o: { ramp: "bone", tone: 0 }, I: "ice", h: { ramp: "ash", tone: 3 }, H: "ash", w: "iceSkin", E: flat("#2a1a10"), p: "pBeak", P: flat("#5a4a3a"), S: flat("#f4f6fa"), Z: flat("#e8eef6"), V: flat("#c8d6e8"), f: "yak", F: { ramp: "yak", tone: 0 }, u: "buff", r: "rope", R: { ramp: "rope", tone: 0 }, T: flat("#f2ecdc"), t: flat("#a39a80"), a: "slate", d: { ramp: "slate", tone: 0 }, A: "silver", b: "leather", N: "leather", n: "leather", e: "snowH", l: "iron", L: "buff", k: "blackD", W: "wing", Y: { ramp: "wing", tone: 3 }, x: "wood", m: "stone", M: { ramp: "stone", tone: 0 }, q: "rope",
    },
    glints: [[15, 2]],
    rows: [
      "3. g 3G g 16. g 3G g", "2. 7G g 3. 6O 3. g 7G", ". 2G g 3. g 2G g 10O g 2G g 3. g 2G", ". 2G . g 2G g . 2G 10O 2G . g 2G g . 2G", ". 2G . G 2g G . g G 10O G g . G 2g G . 2G", ". g G 2. 3G . o 12O o . 3G 2. G g", "2. g G g I 3. 14o 3. I g G g", "2. I g 2G . I . h 2H w E w 2H w E w 2H h . I . 2G g I", ". 2I S 2. 3I . h H 3w 2p 3w H h . 3I 2. S 2I", "S 2I 3S 2I S . h 3H 4p 3H h . S 2I 3S 2I S", "8S 3u 3H 4p 3H 3u 8S", "8S 5u H p 2P p H 5u 8S", "S f 2S f 2S f 6u 4P 6u f 2S f 2S f S", "f F 2f F 3f . 14u . 3f F 2f F f", "2f F 2f F 2f . u 12r u . 2f F 2f F 2f", "7A a . a T 2a T a 2T a T 2a T a . a 7A", ". f F 2f F f . a t a t 8Q t a t a . f F 2f F f", ". 2f F 3f . 4a Q 2o 2Q 2o Q 4a . 3f F 2f 2. 2x", ". f F f F 2f . 4d Q o 4Q o Q 4d . 2f F f F f 2. 2x", ". 2f F 3f . 4a 8Q 4a . 3f F 2f 2. 2x", ". F 3f F f . 5a 6Q 5a . f F 3f F 2. 2x", ". 6b . 16d . 6b 2. 2x", ". b r 2b r b . a A 12a A a . b r 2b r b 2. 2x", ". 2b 2r 2b . 16a . 2b 2r 2b 2. 2x", ". b r 2b r b . 16d . b r 2b r b 2. 2x", ". 2b 2r 2b . a A 12a A a . 2b 2r 2b 2. 2x", ". b r 2b r b . 16a . b r 2b r 6n", "7N . 16d . 4b 7n", "N n N n N n N . a A 12a A a . 4b 7n", "7N . 16a 2. 2b . 7n", ". 5N . 17r 6. 5n", "W Y W Y 2W . r R r R r R r 4Q r R r R r R r . 2W Y W Y W . 2x", "W Y W Y W Y . 7r 4Q 7r . Y W Y W Y W . 2x", "W Y W Y 2W f F 3f F 8f F 3f F f 2W Y W Y W . 2x", "W Y W Y W Y 2f F 3f F 6f F 3f F 2f Y W Y W Y W . 2x", ". W Y W Y W f F 2f F 3f F 2f F 3f F 2f F f W Y W Y W . 5Z", ". W Y W Y W f . f F 2f . f F 2f F f . 2f F f . f W Y W Y 4Z 2x 3Z", "2. W Y W 3. 6L 4. 6L 3. W Y Z 3m q 2x q 2m Z", "2. W . W 3. 6L 4. 6L 3. W . 5m 2q 3m M", "8. 6L 4. 6L 5. 2m M m q 2m q m M m", "8. 6L 4. 6L 5. 3m q 4m q 2m", "9. 4L 6. 4L 6. 2m q 2m M 3m q m", "9. 4l 6. 4l 6. m q 4m M 3m q", "9. 4r 6. 4r 6. 7m M 3m", "9. 4l 6. 4l 7. 8m M", "8. 6l 4. 6l 7. 7M", "7. 8l 2. 8l", "7. k . k . l k . k 2. k . k l . k . k",
    ],
    // In profile, facing right: the clips that move him across the ground turn him with side: 1.
    side: [
      "10. g 3G g 3. 4O", "8. 8G g 7O", "7. 2G g 3. g 2G 8O o", "7. 2G . g G g . 2G 9O", "7. 2G . G g G . g G 9o", "7. g G 2. 2G . g h 5H 2w H", "8. g G g G . I h 4H w E w H 2P", "8. I g G I . 2I h 3H 3w H 4p", "7. S 2I 2S 2I 2S 7H 5p", "6. 11S 5u 2H . 2p", "6. S f 2S f 2S f 3S 7u", "6. f F 2f F 3f F 2f S 6u", "6. F 2f F 2f F 2f F 2f 6u", "6. 2f F 2f F 2f F 3f 5u", "6. f F 2f F 2f F 3f F 7a", "6. 12F 7r", "6. 2W a f F 2f F f a T 2a T 2a T 2a T A", "5. W 2Y W F f F f F f a t 2a t 2a t 2a t A 6. 2x", "5. W Y 2W f F f F 2f 7a 3Q a A 6. 2x", "4. W Y W Y W F 2f F f F 7a Q o Q a A 6. 2x", "4. W Y W Y W f F f F 2f 7a 3Q a A 6. 2x", "4. W Y W Y W f F 2f F f 12d 6. 2x", "4. W Y W Y W 6b 11a A F 5. 2x", "3. W Y W Y 2W b 4r b 11a A 2F 4. 2x", "3. W Y W Y 2W 6b 2a A 8a A 3F 3. 2x", "3. W Y W Y 2W b 4r b 12d . 3F 2. 2x", "3. W Y W Y 2W 6b 11a A . 2F 6n", "2. W Y W Y 2W a 6n 11a A 2. 7n", "2. W Y W Y 2W a N n N n N n 13d . 7n", "2. W Y W Y 2W a 6N 5a A 5a A 2. 7n", "2. W Y W Y W F d . 4N . 11a A 3. 5n", ". W Y W Y 2W F 19r 6. 2x", ". W Y W Y W 2F r R r R r R r R r R r R r R r 2Q 2r 6. 2x", "W Y W Y 2W f F 15r 2Q 2r 6. 2x", "W Y W Y W 2f F 2f F 2f F 2f F 2f F 2f F 2f F f 6. 2x", "W Y W Y f 2F f F f 2F 2f F 2f F 2f F 2f F f F f 5. 5Z", "W Y W 3. F 2f F 2f F 2f F f 2F 2f F 2f 2F f 3. 4Z 2x 3Z", "2W 5. 2f . 2f F 2f . 2f F 2f . 2f F f 3. Z 3m q 2x q 2m Z", "8. 5L 3. 6L 7. 5m 2q 3m M", "8. 5L 3. 6L 7. 2m M m q 2m q m M m", "9. 3L 5. 4L 8. 3m q 4m q 2m", "9. 3l 5. 4l 8. 2m q 2m M 3m q m", "9. 3r 5. 4r 8. m q 4m M 3m q", "9. 3l 5. 4l 8. 7m M 3m", "9. 3l 5. 4l 9. 8m M", "8. k 5l 2. k 7l 7. 7M", "8. 18l", "12. k . k 6. k . k . k",
    ],
  },
  {
    // Era II. A lappet-faced vulture (the most powerful vulture of Africa, its bare red head hung with
    // folds of skin) as the court's executioner: the bare red face and its great pale beak, a brown ruff,
    // wings half open behind the shoulders, black Gothic plate with fluted pauldrons and gold rivets, a
    // scarlet tabard with the white sword of justice, a chained law book, the bird's white thighs, steel
    // greaves and black talons, and an executioner's sword with a red inscription.
    id: "headsman", name: "Gallows Headsman", species: "Lappet-faced vulture", waist: 32, era: 2, size: [40, 48], k: 4 / 3,
    regions: {
      h: { ramp: "vhead", tone: 3 }, H: { ramp: "vhead", tone: 2 }, n: { ramp: "vhead", tone: 1 }, E: flat("#1a0a08"), e: flat("#f6e2b0"), p: "pBeak", P: { ramp: "pBeak", tone: 0 }, d: flat("#3a2e26"), O: "ruffr", o: { ramp: "ruffr", tone: 3 }, j: { ramp: "vwing", tone: 2 }, J: { ramp: "vwing", tone: 1 }, Y: { ramp: "vwing", tone: 3 }, U: { ramp: "ironD", tone: 1 }, R: "iron", r: { ramp: "ironD", tone: 1 }, S: { ramp: "steel", tone: 2 }, a: { ramp: "gold", tone: 3 }, B: "plate", K: { ramp: "steel", tone: 1 }, T: "scarlet", Z: { ramp: "gold", tone: 1 }, Q: { ramp: "bone", tone: 3 }, L: { ramp: "leather", tone: 1 }, y: "gold", N: { ramp: "scarlet", tone: 0 }, w: "ash", W: { ramp: "ash", tone: 0 }, i: "iron", I: { ramp: "iron", tone: 2 }, k: flat("#3a3640"), f: "iron", F: { ramp: "ironD", tone: 1 }, c: "steel", C: { ramp: "steel", tone: 2 }, g: "iron", G: { ramp: "ironD", tone: 0 }, u: { ramp: "iron", tone: 2 }, x: "leather", m: "steel", M: { ramp: "steel", tone: 0 }, q: flat("#9a1e1e"),
    },
    glints: [[32, 3]],
    rows: [
      "Y 3. Y 3. Y 12. Y 3. Y 3. Y", "j Y 2. j Y 2. j Y 3. 6h . Y j 2. Y j 2. Y j 2. 2m", "J j Y . J j Y . J j 2. h 6H h j J . Y j J . Y j J . 4m", ". J j Y J 2j Y J j . h 8H h J Y 2j J Y j J 2. m M 2m", ". J 2j J 3j J j . 2H e E 2H E e 2H J 3j J 2j J 2. m M 2m", "2. J 2j J 3j J . n 3H 2p 3H n 3j J 2j J 3. m M 2m", "2. 2J 2j J 3j . 2n 2H 2p 2H 2n 2j J 2j 2J 3. m M q m", "3. 2J 2j J 2j 2. n H 4p H n 2j J 2j 2J 4. m M 2m", "3. 2J 3j J j 2. 2n 4p 2n j J 3j 2J 4. m M 2m", "3. 6R j 2. n . 3p P . n 4j 2J 5. m M q m", ". 9R 2. n . P 2p P . n 3j 2J 6. m M 2m", "11R 4. P d 6. 5u 3. m M 2m", "10S r O o 2O o 2O o 2O o 7u 2. m M q m", "R a 3R a 3R a R 10O 8u 2. m M 2m", "11r 8O o O 8G 2. m M 2m", ". 9R 11K 2u G 3u G u 2. m M q m", ". 9S Z 10T 8G 2. m M 2m", "2. R a 3R a R B Z 4T 2Q 4T Z 6u 3. m M 2m", "2. 7r B Z 4T 2y 4T Z B K B 6. m M 2m", "5f 2. 3B Z 2T 6Q 2T Z 3B . 2f F 2. m M 2m", "4f F 2. B K B Z 4T 2Q 4T Z B K B . 2f F 2. m M 2m", "4f F 2. B K B Z 4T 2Q 4T Z B K B . 3C 2. m M 2m", "5C 2. 3B Z 4T 2Q 4T Z 3B . c F c 2. 4m", "F c F c F 2. B K B Z 4T 2Q 4T Z B K B . 3F 2. 4m", "5F 2. B K B Z 5T Q 4T Z B K B . 2f F 9M", "5f 2. 3B Z 10T Z 3B . 2f F 3. 2x", "4f F 2. B K B Z 10T Z B K B 5C 5g", "4f F 2. 3B Z 10T Z 3B 4. g G g G g G g", "4f F 2. 7L 4y 7L 4. 8g", "4f F 2. 7L y 2L y 7L 4. g G g G g G g", "5C 2. 3B Z 10T Z B K B 5. 5g", "4F 3. K B K Z 10T Z 3N 7. 2x", ". 4g 3. 2B Z 10T Z N Q N 6. 4M", "6g 3. K Z 10T Z 3N 6. 4M", "g G g G 2g . 4w Z 8T Z 4w 7. 2M", "6g . w W 2w Z 8T Z 2w W w", "5g G . 2w W w Z 8T Z w W 2w", ". 4g 2. W 2w W y T y T y T y T y T w W w W", "7. W w W . w 8. w . W w W", "9. 4I 4. 4I", "8. 6I 2. 6I", "8. i 2I y I i 2. i I y 2I i", "9. 4i 4. 4i", "9. I 2i I 4. I 2i I", "8. i 4I i 2. i 4I i", "7. W w W w W w W 2. W w W w W w W", "7. k W k W k W k 2. k W k W k W k", "7. k . k . k . k 2. k . k . k . k",
    ],
    // In profile, facing right: the clips that move him across the ground turn him with side: 1.
    side: [
      "Y 3. Y", "j Y 2. j Y 2. Y 6. 5h 12. 2m", "J j Y . J j Y . j Y 4. h n 4H h 10. 4m", ". J j Y J 2j Y J j Y 2. h n 6H h 9. m M 2m", ". J 2j J 3j J 2j 2. n 4H e E 2H 9. m M 2m", "2. J 2j J 3j J 2j . n 8H 2P 7. m M 2m", "2. 2J 2j J 3j J j . n 6H 2P 5p 4. m M q m", "3. 2J 2j J 4j 2. n 4H n P 7p P 2. m M 2m", "3. 2J 3j J 3j 2. 2n 2H 2n . 6P 2d 2. m M 2m", "4. 2J 6j 3. 4n 6. 3d 3. m M q m", "5. 2J 5j 3. 3n 8. d 4. m M 2m", "6. 2J 3j O o 2O o n 14. m M 2m", "7. 2J j 8O o O 11. m M q m", "3. 5j . O 6R 5O 10. m M 2m", "3. 2j J 2j . 9R 3O 10. m M 2m", "3. j J j J j 11R K T 10. m M q m", "3. j J j J 11S r K 2T 9. m M 2m", "3. j J j J R a 3R a 3R a 2R K 2T 3F 6. m M 2m", "3. j J j J 12r K 2T 4F 5. m M 2m", "3. j J j Y . 10S B K 2T 5F 4. m M 2m", "3. j J j Y 2. R a 3R a 2R 2B K 2T Z 5F 3. m M 2m", "3. j J Y 4. 5f 4B K 2T Z . 5F 2. m M 2m", "3. j J Y 4. 4f F 4B K 2T Z 2. 4F 2. 4m", "3. j Y 5. 4f F 4B K 2T Z 3. 4F . 4m", "3. j Y 5. 5C 4B K 2T Z 3. 3F 9M", "3. J Y 5. F c F c F 4B K 2T Z 4. 5F 2x", "3. Y 6. 5F 4B K 2T Z 5. 2F 5g", "3. Y 6. 4f F 4B K 2T Z 6. g G g G g G g", "7. 3L 4f F 7L y 6. 8g", "7. 3L 4f F 8L 6. g G g G g G g", "7. B K B 5C 4B K 2T Z 7. 5g", "7. K 3B 4g 5B 2T Z 9. 2x", "8. B K 6g 3B K 2T Z 8. 4M", "9. B g G g G 2g 4B 2T Z 8. 4M", "8. 2w 6g 3w 2T Z 10. 2M", "8. w W 5g G 3w 2T Z", "8. 2w W 4g 4w 2T Z", "8. W 2w W 3w W 3w y T y", "9. W w W . W 2w W . w", "8. 4I 4. 4I", "7. 6I 2. 6I", "7. i 2I y I i 2. i 2I y I i", "8. 4i 4. 4i", "8. I 2i I 4. I 2i I", "8. I 2i I i 3. I 2i I i", "7. 6I i . 6I i", "7. I i I i I i I k I i I i I i I k", "8. k 3. k . 2k 3. k 2. 2k",
    ],
  },
  {
    // Era II. A griffon vulture, the great pale Gyps that gathers over the dead, as the shepherd of souls:
    // a hood and mantle of grey wool, the pale face and hooked beak in the hood, a fleece collar; mail under
    // a leather jerkin with a shepherd's bell on a cord, a long wool robe, wrapped legs and scaled feet with
    // black talons, the feathered arm and the folded wing; a Celtic cross headstone with two candles on its
    // ring for a shield, and a crook of ash wood with a soul lantern hanging from it, cyan with the dead.
    id: "warden", name: "Gravebell Warden", species: "Griffon vulture", waist: 32, era: 2, size: [40, 48], k: 4 / 3,
    regions: {
      z: "wool", Z: { ramp: "wool", tone: 0 }, Y: { ramp: "wool", tone: 3 }, v: { ramp: "woolD", tone: 0 }, V: flat("#e8fffa"), s: flat("#0e0c10"), e: flat("#8ef0e0"), p: { ramp: "gbeak", tone: 1 }, P: { ramp: "gbeak", tone: 0 }, o: { ramp: "gbeak", tone: 2 }, K: flat("#1a1714"), W: "fleece", h: "gdown", H: { ramp: "gdown", tone: 0 }, J: "wool", L: { ramp: "fleece", tone: 1 }, A: "iron", a: { ramp: "iron", tone: 3 }, b: "leather", B: { ramp: "leather", tone: 0 }, S: { ramp: "leather", tone: 0 }, d: { ramp: "leather", tone: 2 }, O: "bronze", C: { ramp: "bronze", tone: 3 }, E: "bone", X: { ramp: "bronze", tone: 2 }, T: "woolD", t: { ramp: "woolD", tone: 3 }, f: "griffon", D: { ramp: "griffon", tone: 0 }, r: { ramp: "griffon", tone: 2 }, R: "wing", I: { ramp: "fleece", tone: 0 }, i: { ramp: "woolD", tone: 2 }, k: "blackD", l: "scale", y: { ramp: "lichen", tone: 0 }, g: "lichen", G: { ramp: "lichen", tone: 0 }, u: { ramp: "lichen", tone: 3 }, w: flat("#e8e0c8"), F: flat("#8ef0e0"), M: flat("#4a6a3a"), m: flat("#2e4a26"), x: "wood", q: flat("#5ec8b4"), Q: { ramp: "ironD", tone: 0 }, j: "iron", n: "leather", N: { ramp: "leather", tone: 0 }, c: { ramp: "fleece", tone: 2 },
    },
    glints: [[33,  8]],
    rows: [
      "16. 6z 13. 3j", "15. z 2Y 5z 11. j 3. j", "14. z Y 7z Z 10. j 3. j", "14. z Y 7z 2Z 9. j 2. j", "2. F 7. F 2. z Y 8v 2Z 9. j N", "2. 2F . 3y . 2F 2. z Y v 6h 2v Z 9. 2Q", "2. 2w . y u g . 2w 2. z Y 8h v Z 8. 4Q", "2. 2w . y G g . 2w 2. z Y h s e 2H e s h v Z 7. Q 4j Q", "2. 4y u g 3y 2. z Y 3h 2P 3h v Z 7. j q 2V q j", ". y 2u y . u g . y G y . z Z v 2h 2o 3h v Z 7. j q 2V q j", "y u y . y u G g y . y G y z Z W 2h 2o 2h 2W Z 7. j 4q j", "5y u G g 5y Z 3W h 2p h 3W Z 2. 3z 2. j q V 2q j", "y u G u G u G g G u G g y 5W 2K 5W . z 2Y 2z . 6j", "y G u G u G g G u G u G J W H 2W H 2W H 2W H W z Y 5z . 4Q", "5y u g G 5y J 11W z Y 4z Z 2. 2Q", "y u y . y u G g y . y G y 2J 2W L 2W L 3W J 5z 2Z 2. 2x", ". y G y . u g G . y G y . 2J 3b A a A a A 2b 7W 2. 2c", "2. 3y u g G 3y 2. 2J 2b A a A a A a 2b W J W . W . W 2. 2x", "3. y u G g G g y 3. J W 3b a A a A 3b W J D f D f D 2. 2c", "3. y u G 3g y 3. J W b S 2b 2c 2b S b W J f D f D f 2. 2x", "3. y u g G 2g y 3. J W 4b 2c 4b W J D f D f D 2. 2x", "3. y u 2g G g y 3. J W 3b S 2X S 3b W J 5f 2. 2x", "3. y u 3g G y 3. J W 2b S X C 2X S 2b W J f D 2f D 2. 2x", "3. y u 3g G y 3. J W 2b S 4X S 2b W J D 4f 2. 2x", "3. y u 2g G g y 2. 2n W b S 6O S b W J z Y 3z 2. 2x", "3. y u g G 2g y 2. n N W 4b 2E 4b W J 5Y 2. 2x", "3. y u G 3g y 2. 2n W b S 7b S W J z Y 3z 2. 2x", "3. y u G 3g y 2. 2n W 10b W J 5z 2. 2x", "3. y u g G 2g y 3. J W 10B W J 3r . 6n", "3. y u 2g G g y 3. J W 4B 2X 4B W 4r . n 4N n", "3. y u 3g G y 3. J W B d 2B 2X 2B d B W 2r R r . 6n", "3. y u 3g G y 3. J W 2d 6b 2d W r 2R r 2. 4n", "3. y u 2g G g y 3. J W 10T W 4R 4. 2x", "3. y u g G 2g y 3. J W 2T t 4T t 2T W 4R 4. 2x", "3. y u G 3g y 3. J W 2T t 4T t 2T W J 3R 4. 2x", "3. y u G 3g y 3. J W T t 6T t T W J 3R 4. 2x", "3. y u g G 2g y 3. J W T t 6T t T W J 3R 4. 2x", "3. y u 2g G g y 3. J W T t 6T t T W J 2R 5. 2x", "2. 2y u 4g G 2y . J W T t 6T t T W J R . R 4. 2x", ". y u M 3g G g 2G y . J W 3L 4T 3L W J R 6. 2x", ". y u 2M 2g G g M G y . J W 4L 2T 4L W J 7. 2x", "2y 2M m M g G M m M 2y 2L i 2I 3. 2I i 3L 7. 2x", "y 6u 4g G y 2. I i I 3. I i I 10. 2x", "y u 9g G y 2. i 2I 3. 2I i 10. 2x", "y 11G y k 4l k 3. k 4l k 6. 2x", "12y 8l . 8l 5. 2x", "12. l . 2l . l . l . l . l . 2l . l 5. 2j", "12. K . 2K . K . K . K . K . 2K . K 5. 2j",
    ],
    // In profile, facing right: the clips that move him across the ground turn him with side: 1.
    side: [
      "14. 5z 16. 3j", "13. z 2Y 4z 14. j 3. j", "12. z Y 7z 13. j 3. j", "11. z Y 9z 5. 3y 4. j 2. j", "11. z Y 5z 3v z Z . F 2. y u g . F 2. j N", "11. z Y 4z v s 4h Z 2F . y G g . 2F . 2Q", "11. z Y 4z v 6h s w . y u g . 2w 4Q", "11. z Y 4z v 2h s e 3h w . y G g . w Q 4j Q", "11. z Y 4z v 5h 2P o 2y u g 2y j q 2V q j", "11. z Z 4z v 4h P 4o . u G y . j q 2V q j", "11. z Z 3z 2W 4h P 2o p K y u G g y j 4q j", "10. z Z z 6W 3h . P p K G u G g G u j q V 2q j", "10. 2z 10W 2. K G u G g G u G 6j", "11. 2W H 2W H 2W H 2W 2. 4y u g G 2y 4Q", "9. r 2J z Y 6z Z 2W . y u y . u G y . G y 2Q", "8. 2r 2J 7z 2Z L W 2. y G y u G g y G . 2x", "7. 3r 2J 9W A a 3. 2y u G g 2y . 2c", "6. 3r R 2J W J W J W b W a W a A 3. y u G 2g y 2. 2x", "5. 2r 3R 4J D f D f D a A a b 3. y u g G g y 2. 2c", "4. r 5R 4J f D f D f 2b c b 3. y u 2g G y 2. 2x", "4. 6R 4J D f D f D 2b c O 3. y u 2g G y 2. 2x", "3. 7R 4J 5f b 3O 3. y u g G g y 2. 2x", "3. 7R 4J f D 2f D b O C O 3. y u G 2g y 2. 2x", "3. 7R 4J z Y 3z b 3O 3. y u G 2g y 2. 2x", "2. 8R 4J 7f 2Y f D . y u g G g y 2. 2x", "2. 8R 4J 7f 2Y f D . y u 2g G y 2. 2x", "2. 8R 5J 9D 2. y u 2g G y 2. 2x", "2. 8R 6J 7b 3. y u g G g y 2. 2x", "2. 7R . 6J 7B 3. y u G 2g y 2. 2n", "2. 6R 2. 6J 4B 2X B 3. y u G 2g y 2. N n", "2. 5R 3. 6J B d 2B 2X B 3. y u g G g y 2. n N", "2. 2R . 2R 3. 6J 3d 4b 3. y u 2g G y 2. 2n", "2. R 2. R 3. 3J 11T 3. y u 2g G y 2. 2x", "2. R 6. 3J 2T t 4T t 3T 3. y u g G g y 2. 2x", "9. 3J 2T t 4T t 3T 3. y u G 2g y 2. 2x", "9. 3J T t 6T t 2T 3. y u G 2g y 2. 2x", "9. 3J T t 6T t 2T 3. y u g G g y 2. 2x", "9. 3J T t 6T t 2T 3. y u 2g G y 2. 2x", "9. 3J T t 6T t 2T 2. y u M 3g G y . 2x", "9. 2J 2L 6T 4L 2. y u 2M g G M y . 2x", "9. J 5L 2T 5L 2. 2y 2M m M g M m y 2x", "9. 2L i 2I 5. L i 2I . y 4u 3g G y 2x", "11. I i I 6. I i I . y u 6g G y 2x", "11. i 2I 6. i 2I . y 8G y 2x", "10. k 4l k 2. k 4l k 10y 2x", "9. 7l . 8l 9. 2x", "9. l . l . 3l . l . l . l . 2l K 8. 2j", "9. K . K . 3K . K . K . K . 2K . K 7. 2j",
    ],
  },
  {
    // Era II. An Andean condor, the great black-and-white vulture of the high Andes, as a smith of the
    // volcano: armour of cooling obsidian split by glowing magma seams, a white ash ruff at the neck, the
    // condor's bare head and comb under it; a hammer whose head is an anvil, its striking face still red.
    id: "forgemaster", name: "Caldera Forgemaster", species: "Andean condor", waist: 32, era: 2, size: [40, 48], k: 4 / 3,
    regions: {
      c: "condC", C: { ramp: "condC", tone: 3 }, H: "condH", n: { ramp: "condH", tone: 0 }, E: flat("#120c0c"), e: flat("#ffb03a"),
      p: "pBeak", P: { ramp: "pBeak", tone: 0 }, q: { ramp: "pBeak", tone: 3 }, w: "ash", W: flat("#ecebef"), X: "obsid", x: { ramp: "obsid", tone: 0 },
      o: { ramp: "obsid", tone: 3 }, m: flat("#ff6a1a"), M: flat("#ffb03a"), Y: flat("#fff0a8"), f: "black", F: { ramp: "black", tone: 0 }, b: "leather",
      z: "beak", i: "iron", I: { ramp: "iron", tone: 0 }, h: "wood", S: { ramp: "steel", tone: 2 }, a: "ironD", A: { ramp: "ironD", tone: 0 },
      g: flat("#ff6a1a"), G: flat("#ffb03a"), y: flat("#fff0a8"), u: "ironD", U: { ramp: "ironD", tone: 0 },
    },
    lamp: { x: 19.5, y: 17, r: 10, c: "#ff8030" },
    glints: [[20, 1]],
    rows: [
      "17. 6c 17.", "16. c C 6c 16.", "3. o 10. 2H 8c 2H 10. o 3.", "3. o X 3. o 4. 4H 6c 4H 4. o 3. X o 3.", "2. X o X 2. X o 4. H E e 2H 4c 2H e E H 4. o X 2. X o X 2.", "2. 3X m 3X 4. 5H 4p 5H 4. 3X m 3X 2.", ". X o 3X m 3X 3. n 4H p 2q p 4H n 3. 3X m 3X o X .", ". 6X m 3X 3. n 3H p 2P p 3H n 3. 3X m 6X .", "3X m 4X m 3X 3. 2n H 4P H 2n 3. 3X m 4X m 3X", "4X m 4X m 2X . w W 2w 6n 2w W w . 2X m 4X m 4X", "5X 2m 5X 2w W 2w W 4w W 2w W 2w 5X 2m 5X", "12x w W 5w 2W 5w W w 12x", "2. 8x 2. 2w 12i 2w 2. 8x 2.", ". W w W w W w W w W 2. x i I 2i I 4i I 2i I i x 2. W w W w W w W w W .", ". 8f 3. X o 2X m 6X m 2X o X 3. 8f .", ". f F 3f F 2f 3. X o 3X m 4X m 3X o X 3. 2f F 3f F f .", "2. 8f 2. 5X a 4i a 5X 2. 8f 2.", "2. o 2X m 3X 3. 4X a 2M 2Y 2M a 4X 3. 3X m 2X o 2.", "2. 5X m X 3. 4X a M 4Y M a 4X 3. X m 5X 2.", "2. f F 2f F 2f 3. 2X m X a 2M 2Y 2M a X m 2X 3. 2f F 2f F f 2.", "2. 7f 3. X m 3X a 4i a 3X m X 3. 7f 2.", "2. 7f 3. 6X m 2X m 6X 3. 7f 2.", ". 10x . 16x . 10x .", ". 2X m 7X . X o 12X o X . 7X m 2X .", ". X o 4X m 2X 2. 4X m 6X m 4X 2. 2X m 4X o X .", ". 9X 2. 3X m 8X m 3X 2. 9X .", ". X m 7X 2. 16i 2. 2X x X x X x 2X .", ". 8X 3. i I 4i M 2Y M 4i I i 3. 2X x X x X x X .", ". 8X 3. 6b i 2M i 6b 3. 8X .", ". x X x X x X x 4. 16b 4. x X 2h X x X .", "2. x X x X x 5. 6b m 2M m 6b 5. x 2h X x 2.", "12. 6b m 2M m 6b 6. 2h 4.", "10. o 7X 4. 7X o 4. 2h 4.", "10. X m 6X 4. 6X m X 4. 2h 4.", "11. 7x 4. 7x 5. 2S 4.", "11. f F 2f F 2f 4. 2f F 2f F f 5. 2h 4.", "11. 7f 4. 7f 5. 2h 4.", "11. 2f F 3f 6. 3f F 2f 5. 2S 4.", "11. 2x m 3x 6. 2x m x g 3G y 4G y 2G g", "11. 2X m 3X 6. 3X g 12u S", "11. 3X m 2X 6. 2X m 2X 4u g 6u .", "11. 2X m 3X 6. 3X g 2X . 3u G 3u 3.", "11. 6i 6. 6i 2. 5u 4.", "11. 6x 6. 6x 2. u U u U u 4.", "10. 7z 6. 7z 7u 3.", "9. 8z 6. 6z 10u .", "9. 8z 6. 6z 2u S 4u S 2u .", "9. z . z . z 2. 2z 4. 2z 2. z . z 10U .",
    ],
    // In profile, facing right: the clips that move him across the ground turn him with side: 1.
    side: [
      "24. 4c 12.", "23. c C 5c 10.", "8. o 12. 5H 4c 10.", "8. o X 3. o 7. 7H 3c 9.", "7. X o X 2. X o 7. 5H E e 2H 2c 8.", "7. 3X m 3X 6. n 9H 4p 6.", "6. X o 3X m 3X 5. n 8H p 3q 2p 5.", "6. 6X m 3X 5. 2n 6H 3P p P p 5.", "5. 3X m 4X m 3X 5. 3n 4H n 4. p P 4.", "5. 4X m 4X m 2X 2. w W 2w 6n 11.", "4. 6X 2m 5X 2w W 2w W 2w W 2w 12.", "4. 13x w W 4w W 4w 12.", "6. 10x X 10i 13.", "8. 4X W w W w W w W w W w 6X 12.", "7. o 2X x 10f x 2X m 3X 12.", "7. 3X x f F 3f F 4f x 3X m 2X 12.", "6. 2X m X x 10f x 3X a 2M 12.", "6. 4X x o 3X m 3X o X x 2X a 2M Y 12.", "6. X m 2X x 5X m 4X x X a M Y 14.", "6. 4X x f F 2f F 4f X m 2X a 2M 13.", "5. 2X m 2X x 10f x 4X m X 12.", "5. 5X x 9f X x 2X m 3X 12.", "5. 5X 12x 6X 12.", "5. 2X m 2X o 2X m 6X o x X m 4X 12.", "5. 5X o 5X m 3X o x 3X m 2X 12.", "5. 8X m 7X x 6X 12.", "5. 5i 11X 7i 12.", "5. i I 3i x X x X x X x X x X x 3i M Y M 13.", "5. 5b 11X 7b 12.", "6. 4b x X x X x X x h x X x 6b 13.", "7. 3b . x X x X x X 3h . 6b 13.", "8. o 9X 4h 3X o 14.", "8. X m 10X 4h 2X 14.", "9. 13x h S h x 14.", "10. 4F 9f . 3h 13.", "10. 4F f F 3f F 3f 2. 2h S h 11.", "10. 4F 9f 4. 4h 9.", "11. 3F 2f F 5f 7. 3h 8.", "11. 4x m 6x 3. g 3G y 4G y 2G g 2.", "11. 5X m 5X 3. 13u S .", "11. 2X m 4X m 3X 5. 4u g 6u 2.", "11. 8X m 2X 7. 3u G 3u 4.", "11. 11i 8. 5u 5.", "11. 11x 8. u U u U u 5.", "10. 14z 5. 7u 4.", "9. 16z 3. 10u 2.", "9. 17z 2. 2u S 4u S 2u 2.", "8. z . 2z 4. z . z . z . 2z . z 2. 10U 2.",
    ],
  },
  {
    // Era II. A king vulture, the painted vulture of the American forests (orange, purple and red on a
    // bare head, a white body), as the totem of the jungle: carved wood pauldrons set with jade, a jade
    // chestplate, a skirt of black feathers, vines round his greaves; a war club of wood, jade and bone.
    id: "warchief", name: "Totem Warchief", species: "King vulture", waist: 32, era: 2, size: [40, 48], k: 4 / 3,
    regions: {
      T: flat("#e2572a"), Q: flat("#9a5aa8"), P: flat("#6a3a7a"), O: flat("#f0902e"), R: flat("#c8463a"), u: flat("#5a4a52"), k: flat("#1e1a1e"),
      E: flat("#f4f0ea"), e: flat("#d0302a"), Y: flat("#f2c04a"), g: "legsG", G: { ramp: "legsG", tone: 0 }, w: "wood", D: { ramp: "wood", tone: 0 },
      J: "jade", j: { ramp: "jade", tone: 3 }, r: flat("#c8463a"), B: "bone", V: "vine", v: { ramp: "vine", tone: 3 }, f: "snowH", F: "black",
      b: "leather", z: "beak", x: "wood", K: "wood", L: { ramp: "wood", tone: 0 }, N: "jade", Z: flat("#c8463a"), s: "bone", U: "vine",
    },
    glints: [[21, 1]],
    rows: [
      "15. 10T 15.", "3. v 3. v 6. 12T 6. v 3. v 3.", "2. v V 2. v V 5. Q 4T 4O 4T Q 5. v V 2. v V 2.", "2. 8w 3. 2Q 2T 6O 2T 2Q 3. 8w 2.", ". 10w 2. Q e E 2Q 4O 2Q E e Q 2. 10w .", ". w 2J 3w 2J 2w 2. 5Q 4R 5Q 2. 2w 2J 3w 2J w .", ". w J D 3w J D 2w 3. P 3Q 4R 3Q P 3. 2w D J 3w D J w .", ". 4w r 5w 3. 4P 4k 4P 3. 5w r 4w .", ". 4w r 5w 4. 4Y 2k 4Y 4. 5w r 4w .", ". w 7D 2w . 4g 8Y 4g . 2w 7D w .", ". w D B D B D B D 2w 18g 2w D B D B D B D w .", ". 10w g G 3g G 6g G 3g G g 10w .", "2. 8w . J B 2J B 2J B 2J B 2J B 2J B J . 8w 2.", "2. 8F 2. 5w 6D 5w 2. 8F 2.", "2. 8F 2. w r 2w D w 4J w D 2w r w 2. 8F 2.", "2. 8F 2. 2w r D w 6J w D r 2w 2. 8F 2.", "2. 8g 2. 3w r 2J j 2J j 2J r 3w 2. 8g 2.", "2. 8F 2. 2w r D w 6J w D r 2w 2. 8F 2.", "2. 8F 2. w r 2w D w 4J w D 2w r w 2. 8F 2.", "2. 8g 2. 5w 6D 5w 2. 8g 2.", "2. 8J 2. 16D 2. 8J 2.", "2. 8w 2. w J 2w J 2w 2J 2w J 2w J w 2. 8w 2.", ". 10w . 16w . 10w .", ". w J 2w J 2w J 2w . 16D . 2w J 2w J 2w J w .", ". 10w . 2w r 2w r 4w r 2w r 2w . 10w .", ". 10V . 16w . 10V .", ". 8b 3. 16V 3. 8b .", ". 8b 3. V v 2V v 2V 2v 2V v 2V v V 3. 2b B b B b B b .", ". b B b B b B b 4. 6w 4J 6w 4. b B b B b B b .", "2. b B b B b 5. 6w 4J 6w 5. b B b B b 2.", "3. J 7. 5F 8w 5F 5. 2x 4.", "3. B 6. 6F w 2J 2w 2J w 6F 4. 2x 4.", "3. J 6. 6F 8w 6F 2. 6U 2.", "10. 6F w 2r 2w 2r w 6F . 8K .", "11. 5F 8w 5F 2. K 2N 2K 2N K .", "11. 5g . 6w . 5g 2. K L N 2K L N K .", "11. 4g 3. 4w 3. 4g 2. 3K 2Z 3K .", "11. 4g 10. 4g 2. 3K 2Z 3K .", "11. 6V 6. 6V 2. K 6L K .", "11. 6w 6. 6w 2. K L 4s L K .", "11. w V 2w V w 6. w V 2w V w 2. 8K .", "11. 6w 6. 6w 2. 8U .", "11. V 2w V 2w 6. 2w V 2w V 2. 2K N 2K N 2K .", "11. 6V 6. 6V 2. K 2N 2K 2N K .", "10. 7z 6. 7z . 3K 2Z 3K .", "9. 8z 6. 8z K 6L K .", "9. 8z 6. 8z 8K .", "9. z . z . z 2. 2z 4. 2z 2. z . z . z . 6N 2.",
    ],
    side: [
      "20. 5T 15.", "8. v 3. v 6. 7T O 13.", "7. v V 2. v V 5. Q 5T 3O 13.", "7. 8w 3. 2Q 5T 4O 11.", "6. 10w 2. 4Q E e 2Q R 3O 10.", "6. w 2J 3w 2J 2w 2. 7Q 5R u 9.", "6. w J D 3w J D 2w 3. P 5Q 4R 2u 9.", "6. 5w r 4w 3. 8P 2R . u 9.", "6. 5w r 4w 4. 6Y 14.", "6. w 7D 2w . 5g 3Y 2g 13.", "6. w D B D B D B D 2w 12g 12.", "6. 10w g G 3g G 3g G 2g 12.", "7. 8w J B 2J B 2J B 2J B J 13.", "6. 3w 8F 9w 14.", "5. 4w 8F 2w r 4w 2J 14.", "5. 2w r w 8F 3w r 2w 3J 14.", "5. 3w r 8g 4w r 2J j J 14.", "5. 2w r w 8F 3w r 2w 3J 14.", "5. w r 2w 8F 2w r 4w 2J 14.", "5. 4w 8g 9w 14.", "5. 4D 8J 9D 14.", "5. w J 11w J 2w J 2w J w 14.", "5. 3D 11w 7D 14.", "5. 4w J 2w J 2w J 5w r 2w r w 14.", "5. 21w 14.", "5. 21V 14.", "5. V v 2V 8b V v 2V v 2V v V 14.", "5. 4w 8b 9w 14.", "5. 4w b B b B b B b 3x 4w 2J w 14.", "6. 4F b B b B b B 8x F 15.", "6. 13F 10x 11.", "6. 13F w 2J w J 8x 8.", "6. 13F 4w J 5. 6U 5.", "7. 12F w 2r w J 4. 8K 4.", "7. 12F 4w J 4. K 2N 2K 2N K 4.", "8. 10g . 4w 5. K L N 2K L N K 4.", "10. 4g . 4g 9. 3K 2Z 3K 4.", "10. 4g . 4g 9. 3K 2Z 3K 4.", "10. 10V 8. K 6L K 4.", "10. 10w 8. K L 4s L K 4.", "10. w V 2w V 2w V 2w 8. 8K 4.", "10. 10w 8. 8U 4.", "10. V 2w V 2w V 2w V 8. 2K N 2K N 2K 4.", "10. 10V 8. K 2N 2K 2N K 4.", "9. 14z 5. 3K 2Z 3K 4.", "8. 16z 4. K 6L K 4.", "8. 17z 3. 8K 4.", "7. z . 2z 4. z . z . z . 2z . z 4. 6N 5.",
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
  // side: 1 is a brute's profile; a name picks one of the figure's other views (the Mobster's "front").
  const view = typeof side === "string" ? war.views?.[side] : side && war.side;
  const g = (view ?? war.rows).map(expand);
  while (g.length < H) g.push(".".repeat(W));
  // Folds and seams drawn over a region, only where it already has ink.
  // The profile is drawn whole: the front's marks would cross it where its own seams are not.
  for (const [x0, y0, x1, y1, ch] of (view ? [] : war.marks) ?? []) {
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
  // A glint may name the parts it shines on, so a view that moves them (a gun put away) leaves it dark.
  for (const [x, y, on] of war.glints ?? []) for (const xx of [x, x + 1]) if (col[y * W + xx] && (!on || on.includes(g[y][xx]))) col[y * W + xx] = GLINT;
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

