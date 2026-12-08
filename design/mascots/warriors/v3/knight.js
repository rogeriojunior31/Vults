// The Carrion Knight's own clips. His gift is steel: the greatsword, the plate that catches light, sparks,
// and the ember eyes behind the visor. Each clip keeps the island's mark, in steel.
const STEEL = "#dfe6ee", STEEL2 = "#bcc6d2", SPARK = "#ffd25a", EMBER = "#ffb347";
const K_ = (o) => ({ hide: "sgqm", ...o });
// The right gauntlet comes off the hilt to do something else; the left keeps the sword.
const RH = { chars: "m", cols: [19, 24], rows: [16, 19] };
const kHand = (x, y) => [["arm", 19, 13, x, y, "steel"], ["hand", x, y, "steel"]]; // steel, so it reads over the iron plate
// A war map: rolled ends, lines of ink, a red cross where the fight is.
const MAP = { r: "#6b4a2a", p: "#e8dcb8", l: "#a08a60", x: "#c8402a" };
const warMap = (open) => pix(17, 12, open
  ? ["r........r", "rpplpppplr", "rplppxpplr", "rppplpplpr", "rplpppplpr", "r........r"]
  : ["rr", "rr", "rr", "rr", "rr", "rr"], MAP);
const FLASK = { s: STEEL2, b: "#7a4a2a", d: "#4a2a1a" };
const flask = (x, y) => pix(x, y, [".s.", "bbb", "bdb", "bbb"], FLASK);

UNIQUE["Carrion Knight"] = {
  // Thinking: head bowed over the pommel, the ember eyes dim, a gauntlet drums on the guard.
  think: { loop: true, frames: [
    { head: [0, 1], drop: RH, recolor: { y: "#a8742a" }, draw: [["hand", 17, 15, "steel"]], ms: 300 },
    { head: [0, 1], drop: RH, recolor: { y: "#a8742a" }, draw: [["hand", 17, 14, "steel"]], fx: [["dot", 25, -2, STEEL]], ms: 200 },
    { head: [0, 1], drop: RH, recolor: { y: "#a8742a" }, draw: [["hand", 17, 15, "steel"]], fx: [["dot", 25, -2, STEEL], ["dot", 27, -4, STEEL]], ms: 200 },
    { head: [0, 1], drop: RH, recolor: { y: "#a8742a" }, draw: [["hand", 17, 14, "steel"]], fx: [["dot", 25, -2, STEEL], ["dot", 27, -4, STEEL], ["dot", 29, -6, STEEL]], ms: 500 },
    { head: [0, 1], drop: RH, blink: 1, draw: [["hand", 17, 15, "steel"]], ms: 140 },
  ] },
  // Reading: he unrolls a war map and studies it; the red cross where the fight is blinks.
  read: { loop: true, frames: [
    { head: [1, 1], vfx: warMap(false), drop: RH, draw: kHand(18, 15), ms: 200 },
    { head: [1, 1], vfx: warMap(true), drop: RH, draw: kHand(25, 15), ms: 600 },
    { head: [1, 2], vfx: warMap(true), drop: RH, draw: kHand(25, 15), ms: 600 },
    { head: [1, 2], vfx: [...warMap(true), ["dots", "#ffffff", 22, 14]], drop: RH, draw: kHand(25, 15), recolor: { y: "#ffe7a0" }, ms: 300 },
    { head: [1, 1], vfx: warMap(true), drop: RH, draw: kHand(25, 15), blink: 1, ms: 120 },
  ] },
  // Asking: he scratches the helm with a gauntlet under a steel "?".
  question: { loop: true, frames: [
    { head: [1, 0], fx: [["ask", 14, -7, STEEL]], drop: RH, draw: kHand(18, 1), ms: 200 },
    { head: [1, 0], fx: [["ask", 14, -7, STEEL]], drop: RH, draw: kHand(19, 0), ms: 200 },
    { head: [1, 0], fx: [["ask", 14, -8, STEEL]], drop: RH, draw: kHand(18, 1), ms: 200 },
    { head: [1, 0], fx: [["ask", 14, -8, STEEL]], drop: RH, draw: kHand(19, 0), ms: 200 },
    { head: [1, 0], fx: [["ask", 14, -7, STEEL]], blink: 1, ms: 120 }, { head: [1, 0], fx: [["ask", 14, -7, STEEL]], ms: 500 },
  ] },
  // Listening: a gauntlet cupped at the helm, sound coming in to it.
  listen: { loop: true, frames: [
    { head: [1, 0], drop: RH, draw: kHand(23, 7), vfx: [["arc", 27, 7, 7, 140, 220, STEEL2, 1], ["arc", 27, 7, 5, 140, 220, STEEL, 1]], ms: 260 },
    { head: [1, 0], drop: RH, draw: kHand(23, 7), vfx: [["arc", 27, 7, 4, 140, 220, "#ffffff", 1]], ms: 260 },
    { head: [1, 0], drop: RH, draw: kHand(23, 7), recolor: { y: "#ffe7a0" }, ms: 500 },
    { head: [1, 0], drop: RH, draw: kHand(23, 7), blink: 1, ms: 120 },
  ] },
  // Speaking: the voice comes out of the visor; the ember eyes flare on each word.
  speak: { loop: true, frames: [
    { fx: [["talk", 23, -4, STEEL]], recolor: { y: "#ffffff" }, glow: 1, ms: 160 },
    { band: 1, fx: [["talk", 23, -4, STEEL]], ms: 140 },
    { fx: [["talk", 23, -4, STEEL2]], recolor: { y: "#ffffff" }, glow: 1, ms: 160 },
    { blink: 1, ms: 110 }, { ms: 300 },
  ] },
  // Dancing: a sword dance, the greatsword spun round the grip while he steps side to side.
  dance: { loop: true, frames: [
    K_({ dx: -1, draw: KW(21, 14, -90), fx: [["note", 4, -3, STEEL]], ms: 160 }),
    K_({ draw: KW(21, 14, 0), vfx: [["arc", 21, 14, 9, -90, 0, STEEL2, 1]], ms: 120 }),
    K_({ dx: 1, draw: KW(21, 14, 90), fx: [["note", 26, -3, STEEL]], ms: 160 }),
    K_({ draw: KW(21, 14, 180), vfx: [["arc", 21, 14, 9, 90, 180, STEEL2, 1]], ms: 120 }),
  ] },
  // Swallowing: the visor lifts and he drinks from a hip flask.
  swallow: { loop: false, frames: [
    { drop: RH, draw: kHand(22, 14), vfx: flask(23, 12), ms: 220 },
    { lift: { chars: "v", rows: [5, 10], dy: -1 }, drop: RH, draw: kHand(23, 9), vfx: flask(24, 6), ms: 200 },
    { lift: { chars: "v", rows: [5, 10], dy: -1 }, head: [0, -1], band: 1, drop: RH, draw: kHand(23, 8), vfx: flask(24, 5), ms: 300 },
    { lift: { chars: "v", rows: [5, 10], dy: -1 }, drop: RH, draw: kHand(23, 9), vfx: flask(24, 6), ms: 160 },
    { drop: RH, draw: kHand(22, 14), vfx: flask(23, 12), blink: 1, ms: 120 }, { ms: 400 },
  ] },
  // Preening: he buffs the breastplate with the gauntlet until it shines.
  preen: { loop: false, frames: [
    { head: [0, 1], drop: RH, draw: kHand(9, 14), ms: 160 },
    { head: [0, 1], drop: RH, draw: kHand(12, 15), vfx: [["dots", "#ffffff", 9, 14]], ms: 160 },
    { head: [0, 1], drop: RH, draw: kHand(16, 14), vfx: [["dots", "#ffffff", 12, 15]], ms: 160 },
    { head: [0, 1], drop: RH, draw: kHand(12, 15), vfx: [["dots", "#ffffff", 16, 14]], ms: 160 },
    { vfx: [["burst", 18, 13, 2, "#ffffff"], ["burst", 6, 13, 1, "#ffffff"]], glow: 1, ms: 220 },
    { blink: 1, ms: 120 }, { ms: 400 },
  ] },
  // Startled: he jumps into guard, the greatsword snapped up before him.
  startle: { loop: false, frames: [
    K_({ dy: -2, draw: KW(23, 13, -45), fx: [["bang", 15, -8]], glow: 1, ms: 120 }),
    K_({ draw: KW(23, 13, -45), fx: [["bang", 15, -6]], vfx: [["burst", 30, 5, 2, STEEL]], glow: 1, ms: 160 }),
    K_({ draw: KW(23, 13, -45), fx: [["bang", 15, -6]], glow: 1, ms: 500 }),
    K_({ draw: KW(23, 13, -45), blink: 1, ms: 120 }), { ms: 400 },
  ] },
  // Basking: leaning on the sword, eyes shut; the sun throws glints across his plate.
  sun: { loop: true, frames: [
    { lean: -1, head: [0, -1], blink: 1, vfx: [...SUNBALL, ["burst", 11, 2, 1, "#ffffff"], ["burst", 19, 13, 1, "#ffffff"]], ms: 600 },
    { lean: -1, head: [0, -1], blink: 1, band: 1, vfx: [...SUNBALL, ["burst", 20, 6, 1, "#ffffff"], ["burst", 6, 13, 1, "#ffffff"]], ms: 600 },
  ] },
  // Threatening: the greatsword hauled back over the shoulder, eyes burning red, trembling to strike.
  threat: { loop: true, frames: [
    K_({ lean: -1, draw: KW(18, 8, -135), recolor: { y: "#ff3a2a" }, glow: 1, ms: 420 }),
    K_({ lean: -1, dx: 1, draw: KW(18, 8, -135), recolor: { y: "#ff3a2a" }, fx: [["vein", 23, -4]], glow: 1, ms: 80 }),
    K_({ lean: -1, dx: -1, draw: KW(18, 8, -135), recolor: { y: "#ff3a2a" }, fx: [["vein", 23, -4]], glow: 1, ms: 80 }),
    K_({ lean: -1, draw: KW(18, 8, -135), recolor: { y: "#ff6a3a" }, vfx: [["burst", 8, -3, 1, STEEL]], glow: 1, ms: 360 }),
  ] },
  // Gaping: he props the visor up for air; steam breathes out of it.
  gape: { loop: true, frames: [
    { lift: { chars: "v", rows: [5, 10], dy: -1 }, drop: RH, draw: kHand(22, 6), ms: 260 },
    { lift: { chars: "v", rows: [5, 10], dy: -2 }, drop: RH, draw: kHand(22, 5), blink: 1, vfx: [["puff", 26, 8, 1]], ms: 360 },
    { lift: { chars: "v", rows: [5, 10], dy: -2 }, drop: RH, draw: kHand(22, 5), blink: 1, vfx: [["puff", 28, 5, 2]], ms: 420 },
    { head: [0, -1], vfx: [["puff", 29, 2, 1]], ms: 260 }, { ms: 500 },
  ] },
  // Flying: he cannot, so he leaps: up with the greatsword raised, and down point-first into the ground.
  fly: { loop: true, frames: [
    { band: 1, ms: 200 },
    K_({ dy: -4, draw: KW(21, 10, -90), ms: 140 }),
    K_({ dy: -7, draw: KW(21, 10, -90), glow: 1, ms: 200 }),
    K_({ dy: -5, draw: KW(21, 16, 90), vfx: [["trail", 21, -4, 21, 8, STEEL2]], ms: 90 }),
    K_({ dy: -1, draw: KW(21, 20, 90), vfx: [["trail", 21, 0, 21, 14, STEEL2]], ms: 80 }),
    K_({ draw: KW(21, 21, 90), vfx: [["burst", 21, 35, 4, SPARK], ["ring", 21, 35, 8, 1, STEEL2, true]], glow: 1, ms: 160 }),
    K_({ draw: KW(21, 21, 90), vfx: [["puff", 14, 34, 1], ["puff", 27, 34, 1]], ms: 400 }),
    { ms: 400 },
  ] },
  // Editing: he works the blade across his knee with a whetstone; sparks fly with each stroke.
  edit: { loop: true, frames: [
    K_({ head: [1, 1], draw: [...KW(17, 22, 0), ["hand", 22, 21, "iron"]], ms: 180 }),
    K_({ head: [1, 1], draw: [...KW(17, 22, 0), ["hand", 26, 21, "iron"]], fx: [["spark", 28, 20]], ms: 140 }),
    K_({ head: [1, 1], draw: [...KW(17, 22, 0), ["hand", 30, 21, "iron"]], fx: [["star", 31, 19]], ms: 140 }),
    K_({ head: [1, 1], draw: [...KW(17, 22, 0), ["hand", 22, 21, "iron"]], ms: 160 }),
    K_({ head: [1, 1], draw: [...KW(17, 22, 0), ["hand", 27, 21, "iron"]], fx: [["spark", 29, 20]], ms: 140 }),
    K_({ head: [1, 1], draw: KW(17, 22, 0), vfx: [["burst", 29, 22, 1, "#ffffff"]], blink: 1, ms: 200 }),
  ] },
};

// Refinements: bigger props so they read at 1x, and idle, hello and done no longer all raise the sword.
const KN = UNIQUE["Carrion Knight"];
const bigMap = (open) => pix(16, 10, open
  ? ["r............r", "rpplpppppplppr", "rplpplpxppplpr", "rpppplppppplpr", "rplppppplpplpr", "rppplppppppppr", "r............r"]
  : ["rr", "rr", "rr", "rr", "rr", "rr", "rr"], { ...MAP });
KN.read = { loop: true, frames: [
  { head: [1, 1], drop: RH, vfx: bigMap(false), draw: kHand(17, 13), ms: 200 },
  { head: [1, 1], drop: RH, vfx: bigMap(true), draw: kHand(29, 13), ms: 600 },
  { head: [1, 2], drop: RH, vfx: bigMap(true), draw: kHand(29, 13), ms: 600 },
  { head: [1, 2], drop: RH, vfx: [...bigMap(true), ["burst", 23, 12, 1, "#ffffff"]], draw: kHand(29, 13), recolor: { y: "#ffe7a0" }, ms: 300 },
  { head: [1, 1], drop: RH, vfx: bigMap(true), draw: kHand(29, 13), blink: 1, ms: 120 },
] };
const bigFlask = (x, y) => pix(x, y, [".ss.", ".dd.", "bbbb", "bBbb", "bBbb", "bbbb"], { s: STEEL, d: "#4a2a1a", b: "#7a4a2a", B: "#a8743a" });
KN.swallow = { loop: false, frames: [
  { drop: RH, draw: kHand(22, 15), vfx: bigFlask(23, 11), ms: 220 },
  { drop: RH, head: [0, -1], draw: kHand(23, 9), vfx: bigFlask(24, 4), ms: 200 },
  { drop: RH, head: [0, -1], band: 1, draw: kHand(23, 8), vfx: bigFlask(24, 2), ms: 320 },
  { drop: RH, head: [0, -1], draw: kHand(23, 9), vfx: bigFlask(24, 4), ms: 160 },
  { drop: RH, draw: kHand(22, 15), vfx: bigFlask(23, 11), blink: 1, ms: 120 }, { ms: 400 },
] };
// Preening: a red cloth in the gauntlet buffs the breastplate; the shine follows it and flashes.
const rag = (x, y) => pix(x, y, ["rr.", "rRr", ".rr"], { r: "#a8262a", R: "#d84a3a" });
KN.preen = { loop: false, frames: [
  { head: [0, 1], drop: RH, draw: kHand(10, 14), vfx: rag(9, 13), ms: 160 },
  { head: [0, 1], drop: RH, draw: kHand(13, 15), vfx: [...rag(12, 14), ["dots", "#ffffff", 9, 14, 10, 14]], ms: 160 },
  { head: [0, 1], drop: RH, draw: kHand(16, 14), vfx: [...rag(15, 13), ["dots", "#ffffff", 12, 15, 13, 15]], ms: 160 },
  { head: [0, 1], drop: RH, draw: kHand(13, 15), vfx: [...rag(12, 14), ["dots", "#ffffff", 15, 14, 16, 14]], ms: 160 },
  { drop: RH, draw: kHand(20, 16), vfx: [...rag(19, 15), ["burst", 12, 14, 3, "#ffffff"]], glow: 1, ms: 240 },
  { blink: 1, ms: 120 }, { ms: 400 },
] };
// Idle: the wind comes up; his cape billows, a dead leaf blows past, and he turns his helm into it.
const CAPE = (dx) => ({ chars: "cw", rows: [12, 34], dx, dy: 0 });
KN.idle = { loop: true, frames: idleOf([
  { lift: CAPE(-1), vfx: [["dots", "#8a6a3a", 32, 6, 33, 6]], ms: 200 },
  { lift: CAPE(-2), head: [1, 0], vfx: [["dots", "#8a6a3a", 26, 4, 27, 5]], ms: 220 },
  { lift: CAPE(-1), head: [1, 0], vfx: [["dots", "#8a6a3a", 19, 2, 20, 2]], ms: 220 },
  { lift: CAPE(-2), vfx: [["dots", "#8a6a3a", 11, 3, 12, 4]], ms: 220 },
  { lift: CAPE(-1), head: [-1, 0], vfx: [["dots", "#8a6a3a", 4, 1, 5, 1]], ms: 220 },
  { lift: CAPE(-1), head: [-1, 0], blink: 1, ms: 120 },
  { head: [-1, 0], ms: 400 },
]) };
// Hello: the salute keeps the raised blade and the bow, without the done's flash at the point.
KN.hello = { loop: true, frames: [...HELLO["Carrion Knight"].map((f) => (f.vfx ? { ...f, vfx: f.vfx.filter((v) => v[0] !== "burst" || v[2] > 10) } : f)), { ms: 1200 }] };
// Done: no longer just a raised sword; he drives it into the ground and the ground answers:
// a shockwave and a crown of sparks, and his eyes flare.
KN.done = { loop: false, frames: [
  K_({ draw: KW(21, 10, -90), glow: 1, ms: 200 }),
  K_({ dy: -2, draw: KW(21, 8, -90), vfx: [["burst", 21, -4, 2, STEEL]], glow: 1, ms: 160 }),
  K_({ draw: KW(20, 18, 90), vfx: [["trail", 20, 4, 20, 16, STEEL2]], ms: 70 }),
  K_({ draw: KW(20, 20, 90), vfx: [["burst", 20, 35, 5, SPARK], ["ring", 20, 35, 6, 1, STEEL, false]], recolor: { y: "#ffffff" }, glow: 1, ms: 140 }),
  K_({ draw: KW(20, 20, 90), vfx: [["ring", 20, 35, 12, 2, STEEL2, true], ["dots", SPARK, 10, 26, 30, 25, 6, 30, 33, 29, 14, 22, 27, 21]], recolor: { y: "#ffffff" }, glow: 1, ms: 180 }),
  K_({ draw: KW(20, 20, 90), vfx: [["ring", 20, 35, 16, 2, "#55545f", true], ["dots", EMBER, 8, 30, 31, 31, 12, 25, 28, 24]], glow: 1, ms: 220 }),
  K_({ draw: KW(20, 20, 90), vfx: [["puff", 12, 34, 1], ["puff", 28, 34, 1]], glow: 1, ms: 300 }),
  K_({ draw: KW(20, 20, 90), head: [0, -1], recolor: { y: "#ffe7a0" }, glow: 1, ms: 600 }),
] };
// Fly: the ground-slam is now the done's, so the leap is about the cape: it spreads and beats like wings.
KN.fly = { loop: true, frames: [
  { band: 1, ms: 200 },
  { dy: -3, lift: { ...CAPE(-2), dy: -1 }, ms: 120 },
  { dy: -6, lift: { ...CAPE(-3), dy: 1 }, vfx: [["dots", "#55545f", 2, 30, 6, 32]], ms: 140 },
  { dy: -7, lift: { ...CAPE(-2), dy: -2 }, ms: 140 },
  { dy: -7, lift: { ...CAPE(-3), dy: 1 }, ms: 140 },
  { dy: -5, lift: { ...CAPE(-2), dy: -1 }, ms: 140 },
  { dy: -2, lift: CAPE(-1), ms: 120 },
  { band: 1, vfx: [["puff", 8, 34, 1], ["puff", 22, 34, 1]], ms: 200 }, { ms: 500 },
] };
// The cape is drawn past the figure's edge when the wind or a leap takes it (moving cells could not leave the grid).
const CL = { a: "#221a28", b: "#35293e", c: "#4c3c57", r: "#6a2030" };
const capeFlap = (k) => pix(-3, 13, [
  ["...ab", "..abb", ".abbc", "abbbc", "abbcc", ".abcc", "..abc", "...ab"],
  ["....a", "...ab", "..abb", ".abbc", "abbcc", "abbcc", ".abbc", "..abr", "...ar"],
  ["..aab", ".abbb", "abbbc", "abbcc", "abccc", "abbcc", "abbcr", ".abrr", "..arr", "...a."],
][k], CL);
const capeWing = (up, dy) => pix(-3, (up ? 6 : 12) + dy, up
  ? ["a......", "ab.....", "abb....", ".abbb..", "..abbcc", "...abcc", "....abc"]
  : ["....abc", "...abcc", "..abbcc", ".abbb..", "abb....", "ab.....", "a......"], CL);
KN.idle = { loop: true, frames: idleOf([
  { vfx: [...capeFlap(0), ["dots", "#8a6a3a", 32, 6, 33, 6]], ms: 200 },
  { head: [1, 0], vfx: [...capeFlap(1), ["dots", "#8a6a3a", 26, 4, 27, 5]], ms: 220 },
  { head: [1, 0], vfx: [...capeFlap(2), ["dots", "#8a6a3a", 19, 2, 20, 2]], ms: 220 },
  { vfx: [...capeFlap(1), ["dots", "#8a6a3a", 11, 3, 12, 4]], ms: 220 },
  { head: [-1, 0], vfx: [...capeFlap(2), ["dots", "#8a6a3a", 4, 1, 5, 1]], ms: 220 },
  { head: [-1, 0], blink: 1, vfx: capeFlap(0), ms: 120 },
  { head: [-1, 0], ms: 400 },
]) };
KN.fly = { loop: true, frames: [
  { band: 1, ms: 200 },
  { dy: -3, vfx: capeWing(false, -3), ms: 120 },
  { dy: -6, vfx: capeWing(true, -6), ms: 140 },
  { dy: -7, vfx: capeWing(false, -7), ms: 140 },
  { dy: -7, vfx: capeWing(true, -7), ms: 140 },
  { dy: -5, vfx: capeWing(false, -5), ms: 140 },
  { dy: -2, vfx: capeFlap(2), ms: 120 },
  { band: 1, vfx: [["puff", 8, 34, 1], ["puff", 22, 34, 1]], ms: 200 }, { ms: 500 },
] };
KN.done.frames[3] = K_({ draw: KW(20, 20, 90), vfx: [["burst", 20, 34, 7, SPARK], ["ring", 20, 35, 7, 1, STEEL, false]], recolor: { y: "#ffffff" }, glow: 1, ms: 160 });
