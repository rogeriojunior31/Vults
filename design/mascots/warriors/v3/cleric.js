// Each warrior's own version of every island clip, one file per warrior. A clip must read at a glance:
// the island's mark for the state (dots, "?", waves, "z") stays, in the warrior's own colour and with
// their own gift. The Pale Sun Cleric's gift is light: the halo, the sun on the tabard, the mace.
const UNIQUE = {};

// A small picture from rows of letters, each letter a colour: one "dots" item per colour.
function pix(x0, y0, rows, colours) {
  const by = {};
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (colours[ch]) (by[ch] ??= []).push(x0 + x, y0 + y); }));
  // A picture: a brute's scaling moves it whole and keeps its pixels.
  return Object.entries(by).map(([ch, xy]) => Object.assign(["dots", colours[ch], ...xy], { pic: [x0, y0] }));
}

const GOLD = "#f2d98a", PALE = "#fff1a8", WHITE = "#fff6c8", DEEP = "#d0a64a";
const HALO = (dy, dx = 0) => ({ chars: "O", rows: [0, 9], dy, dx });
// A tome that floats open before him, its pages lit from below.
const TOME = { c: "#6b3a2a", p: "#f4ecd6", l: "#b8a98a", g: GOLD };
const tome = (y, turn) => pix(26, y, turn
  ? ["...p...", "...pp..", "cpplllc", "cplcppc", "cpplppc", "ccccccc"]
  : [".......", "ccc.ccc", "cplcplc", "cppcppc", "cplcplc", "ccccccc"], TOME);
// A golden chalice.
const CUP = { g: GOLD, d: DEEP, w: "#8ab4e8" };
// A small sun in the top corner, rays out.
const SUNBALL = pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: DEEP, S: GOLD, W: "#ffffff" });
const chalice = (x, y) => pix(x, y, ["ggggg", "gwwwg", "gdddg", ".ggg.", "..g..", "..g..", ".ggg."], CUP);

UNIQUE["Pale Sun Cleric"] = {
  // Thinking: eyes shut in prayer, the halo warms, and the thought rises as motes of light.
  think: { loop: true, frames: [
    { head: [0, 1], blink: 1, ms: 500 },
    { head: [0, 1], blink: 1, recolor: { O: PALE }, fx: [["dot", 17, -3, PALE]], ms: 420 },
    { head: [0, 1], blink: 1, recolor: { O: PALE }, fx: [["dot", 17, -3, PALE], ["dot", 19, -5, PALE]], ms: 420 },
    { head: [0, 1], blink: 1, recolor: { O: WHITE }, fx: [["dot", 17, -3, PALE], ["dot", 19, -5, PALE], ["dot", 21, -7, WHITE]], glow: 1, ms: 700 },
    { head: [0, 1], ms: 160 },
  ] },
  // Reading: a tome floats open before him; his eyes go down the page, and he turns it.
  read: { loop: true, frames: [
    { head: [1, 1], vfx: [...tome(9), ["dots", "#fff1a8", 27, 15, 29, 15, 31, 15]], ms: 700 },
    { head: [1, 2], vfx: [...tome(9), ["dots", "#fff1a8", 27, 15, 29, 15, 31, 15]], ms: 700 },
    { head: [1, 1], vfx: [...tome(9, true), ["dots", "#fff1a8", 27, 15, 29, 15, 31, 15]], ms: 160 },
    { head: [1, 1], vfx: [...tome(9), ["dots", "#fff1a8", 27, 15, 29, 15, 31, 15]], blink: 1, ms: 120 },
    { head: [1, 1], vfx: [...tome(9), ["dots", "#fff1a8", 27, 15, 29, 15, 31, 15]], recolor: { O: PALE }, ms: 600 },
  ] },
  // Asking: a "?" of light over the head, the head tilted, the halo flickering as he waits.
  question: { loop: true, frames: [
    { head: [1, 0], fx: [["ask", 12, -8, GOLD]], recolor: { O: PALE }, ms: 600 },
    { head: [1, 0], fx: [["ask", 12, -8, PALE]], ms: 300 },
    { head: [1, 0], fx: [["ask", 12, -8, GOLD]], recolor: { O: PALE }, blink: 1, ms: 120 },
    { head: [1, 0], fx: [["ask", 12, -8, GOLD]], ms: 600 },
  ] },
  // Listening: turned toward us, eyes shut; waves of light come in to him, not out.
  listen: { loop: true, frames: [
    { head: [1, 0], blink: 1, vfx: [["arc", 21, 4, 6, -50, 50, DEEP, 1]], ms: 260 },
    { head: [1, 0], blink: 1, vfx: [["arc", 21, 4, 4, -50, 50, GOLD, 1]], ms: 260 },
    { head: [1, 0], blink: 1, vfx: [["arc", 21, 4, 2, -50, 50, PALE, 1]], recolor: { O: PALE }, ms: 260 },
    { head: [1, 0], ms: 500 },
  ] },
  // Speaking: he preaches, the mace marking each word, and the words go out as light.
  speak: { loop: true, frames: [
    { gear: [0, -1], fx: [["talk", 21, -4, GOLD]], vfx: [["arc", 21, 5, 2, -40, 40, PALE, 1]], ms: 200 },
    { band: 1, fx: [["talk", 21, -4, GOLD]], vfx: [["arc", 21, 5, 4, -40, 40, GOLD, 1]], ms: 160 },
    { gear: [0, -1], fx: [["talk", 21, -4, PALE]], vfx: [["arc", 21, 5, 2, -40, 40, PALE, 1]], ms: 200 },
    { blink: 1, ms: 110 }, { ms: 300 },
  ] },
  // Dancing: a festival step, side to side; the halo bounces and the notes are gold.
  dance: { loop: true, frames: [
    { dx: -1, lift: HALO(-1), gear: [-1, 0], fx: [["note", 5, -3, GOLD]], ms: 220 },
    { dy: -1, band: 1, fx: [["note", 5, -4, GOLD]], ms: 200 },
    { dx: 1, lift: HALO(-1), gear: [1, 0], fx: [["note", 21, -3, GOLD]], ms: 220 },
    { dy: -1, band: 1, fx: [["note", 21, -4, GOLD]], ms: 200 },
  ] },
  // Swallowing: he drinks from a golden chalice, head back, and the halo glows for it.
  swallow: { loop: false, frames: [
    { vfx: chalice(26, 12), ms: 260 },
    { head: [0, -1], vfx: chalice(22, 1), ms: 200 },
    { head: [0, -1], band: 1, vfx: chalice(22, 0), ms: 260 },
    { head: [0, -1], vfx: chalice(22, 1), recolor: { O: PALE }, glow: 1, ms: 200 },
    { vfx: chalice(26, 12), blink: 1, ms: 120 }, { ms: 500 },
  ] },
  // Preening: straightens the halo and polishes it; a shine runs around the ring.
  preen: { loop: false, frames: [
    { lift: HALO(1), ms: 260 },
    { lift: HALO(0), dy: -1, ms: 140 },
    { vfx: [["burst", 7, 4, 1, "#ffffff"]], ms: 120 },
    { vfx: [["burst", 10, 0, 1, "#ffffff"]], ms: 120 },
    { vfx: [["burst", 16, 0, 1, "#ffffff"]], ms: 120 },
    { vfx: [["burst", 19, 4, 1, "#ffffff"]], recolor: { O: PALE }, glow: 1, ms: 160 },
    { blink: 1, ms: 120 }, { ms: 400 },
  ] },
  // Startled: he jumps and the halo jumps higher, then drops back on his head.
  startle: { loop: false, frames: [
    { dy: -3, lift: HALO(-1), fx: [["bang", 21, -6]], glow: 1, ms: 120 },
    { dy: -2, lift: HALO(-1), fx: [["bang", 21, -6]], glow: 1, ms: 120 },
    { lift: HALO(-1), fx: [["bang", 21, -6]], ms: 120 },
    { lift: HALO(1), fx: [["bang", 21, -6]], ms: 90 },
    { fx: [["bang", 21, -6]], ms: 400 }, { blink: 1, ms: 110 }, { ms: 400 },
  ] },
  // Basking: face up to a sun in the corner, eyes shut; its rays reach him and the sun on his tabard shines back.
  sun: { loop: true, frames: [
    { head: [0, -1], lean: -1, blink: 1, recolor: { S: "#ffffff" }, vfx: [...SUNBALL, ["dots", PALE, 4, -1, 6, 1, 8, 3]], glow: 1, ms: 700 },
    { head: [0, -1], lean: -1, blink: 1, band: 1, recolor: { S: "#ffffff", O: PALE }, vfx: [...SUNBALL, ["dots", PALE, 5, 0, 7, 2, 9, 4], ["burst", 12, 15, 2, PALE]], glow: 1, ms: 700 },
  ] },
  // Threatening: the mace raised high, the halo flares white-hot, eyes burning, leaning in.
  threat: { loop: true, frames: [
    { drop: { chars: "mxn", cols: [20, 29] }, draw: CM(21.5, 7, -90), lean: 1, recolor: { O: "#ffffff", e: "#ffd25a" }, glow: 1, ms: 500 },
    { drop: { chars: "mxn", cols: [20, 29] }, draw: CM(21.5, 6, -90), lean: 1, recolor: { O: PALE, e: "#ffd25a" }, vfx: [["ring", 21, -4, 3, 3, PALE, true]], glow: 1, dx: 1, ms: 160 },
    { drop: { chars: "mxn", cols: [20, 29] }, draw: CM(21.5, 7, -90), lean: 1, recolor: { O: "#ffffff", e: "#ffd25a" }, glow: 1, ms: 400 },
  ] },
  // Gaping: struck by a vision, he looks up open-mouthed into a beam of light from above.
  gape: { loop: true, frames: [
    { head: [0, -1], lean: -1, vfx: [["pillar", 10, 15, -8, -1]], recolor: { O: WHITE }, glow: 1, ms: 600 },
    { head: [0, -1], lean: -1, vfx: [["pillar", 11, 14, -8, -1]], recolor: { O: PALE }, glow: 1, ms: 400 },
    { head: [0, -1], lean: -1, blink: 1, vfx: [["pillar", 11, 14, -8, -1]], ms: 120 },
    { lean: -1, ms: 400 },
  ] },
  // Flying: he cannot fly, so he is lifted: rings of light carry him up and he drifts down like a feather.
  fly: { loop: true, frames: [
    { vfx: [["ring", 13, 35, 8, 2, PALE, true]], recolor: { O: PALE }, glow: 1, ms: 200 },
    { dy: -3, vfx: [["ring", 13, 35, 8, 2, GOLD, true], ["ring", 13, 33, 6, 1, PALE, true]], recolor: { O: WHITE }, glow: 1, ms: 220 },
    { dy: -6, vfx: [["ring", 13, 34, 6, 1, DEEP, true], ["ring", 13, 31, 7, 2, PALE, true], ["dots", PALE, 4, 30, 22, 28]], recolor: { O: WHITE }, glow: 1, ms: 400 },
    { dy: -5, vfx: [["dots", GOLD, 4, 24, 22, 22, 13, 33]], recolor: { O: PALE }, ms: 260 },
    { dy: -3, vfx: [["dots", DEEP, 5, 30, 21, 31]], ms: 260 },
    { dy: -1, ms: 220 }, { band: 1, vfx: [["ring", 13, 35, 7, 1, GOLD, true]], ms: 200 }, { ms: 500 },
  ] },
};

// Sleeping: the halo slips down over his eyes as he dozes, and dims to an ember.
UNIQUE["Pale Sun Cleric"].sleep = { loop: true, frames: [
  { head: [0, 1], band: 1, blink: 1, lift: HALO(1), recolor: { O: "#8a7a5a" }, fx: [["zs", 18, -3]], ms: 1400 },
  { head: [0, 1], blink: 1, lift: HALO(2), recolor: { O: "#a08850" }, fx: [["zs", 18, -3], ["z", 21, -8]], ms: 1400 },
  { head: [0, 1], band: 1, blink: 1, lift: HALO(2), recolor: { O: "#6b5a3a" }, fx: [["zs", 18, -3]], vfx: [["dots", GOLD, 5, 6]], ms: 1400 },
  { head: [0, 1], blink: 1, lift: HALO(1), recolor: { O: "#8a7a5a" }, fx: [["zs", 18, -3], ["z", 21, -8]], vfx: [["dots", DEEP, 5, 11]], ms: 1400 },
] };

// Done: he calls down the sun. The mace goes up, a ray from the sky strikes its head, a sigil opens under
// his feet and he rises in it, the sun on his tabard blazing; light rains, and he lands, mace still high.
const UP = { drop: MACE, draw: CM(21.5, 6, -90) };
const SIGIL = (rx, c) => [["ring", 13, 35, rx, Math.max(1, Math.round(rx / 5)), c, true], ["ring", 13, 35, Math.max(2, rx - 3), 1, c, false]];
UNIQUE["Pale Sun Cleric"].done = { loop: false, frames: [
  { ...UP, recolor: { O: PALE }, ms: 180 },
  { ...UP, recolor: { O: WHITE }, fx: [["star", 21, -8]], glow: 1, ms: 120 },
  { ...UP, recolor: { O: WHITE }, vfx: [["pillar", 20, 23, -8, -4]], glow: 1, ms: 80 },
  { ...UP, recolor: { O: "#ffffff", S: "#ffffff" }, vfx: [["pillar", 20, 23, -8, -3], ["burst", 22, -4, 4, PALE], ...SIGIL(5, GOLD)], glow: 1, ms: 120 },
  { ...UP, dy: -1, recolor: { O: "#ffffff", S: "#ffffff" }, vfx: [["burst", 22, -4, 3, WHITE], ["burst", 12, 15, 3, PALE], ...SIGIL(9, PALE)], glow: 1, ms: 120 },
  { ...UP, dy: -3, recolor: { O: "#ffffff", S: "#ffffff" }, vfx: [["burst", 12, 15, 5, PALE], ["ring", 13, 3, 11, 9, PALE, true], ...SIGIL(12, GOLD)], glow: 1, ms: 160 },
  { ...UP, dy: -3, recolor: { O: "#ffffff", S: "#ffffff" }, vfx: [["burst", 12, 15, 6, GOLD], ["ring", 13, 3, 14, 11, GOLD, true], ...SIGIL(14, DEEP),
    ["dots", WHITE, 1, -2, 26, -1, 4, 8, 24, 6]], glow: 1, ms: 200 },
  { ...UP, dy: -2, recolor: { O: PALE, S: "#ffffff" }, vfx: [["ring", 13, 3, 16, 12, DEEP, true], ...SIGIL(12, DEEP),
    ["dots", PALE, 2, 4, 25, 5, 6, 14, 22, 13, 0, 20]], glow: 1, ms: 200 },
  { ...UP, dy: -1, recolor: { O: PALE }, vfx: [["dots", GOLD, 3, 12, 24, 13, 7, 22, 21, 21, 1, 27]], glow: 1, ms: 200 },
  { ...UP, recolor: { O: PALE }, vfx: [["ring", 13, 35, 9, 2, GOLD, true], ["puff", 5, 34, 1], ["puff", 21, 34, 1], ["dots", DEEP, 4, 30, 22, 31]], glow: 1, ms: 180 },
  { ...UP, recolor: { O: PALE }, fx: [["star", 21, -8]], glow: 1, ms: 600 },
] };

// Three states, three different lights, so they never read alike:
//  search: a lamp-beam from his eyes sweeping the ground; approval: the halo blinks amber like a beacon;
//  done: the sun called down (a ray, a sigil under the feet, the tabard blazing), no rings round the head.
const BEAM = (x1, y1) => [["trail", 20, 5, x1, y1, PALE], ["trail", 20, 5, x1 - 3, y1 + 2, GOLD], ["trail", 20, 5, x1 + 3, y1 - 2, GOLD],
  ["dots", WHITE, x1, y1, x1 - 3, y1 + 2, x1 + 3, y1 - 2]];
const BEAM_L = (x1, y1) => [["trail", 9, 5, x1, y1, PALE], ["trail", 9, 5, x1 + 3, y1 + 2, GOLD], ["trail", 9, 5, x1 - 3, y1 - 2, GOLD],
  ["dots", WHITE, x1, y1, x1 + 3, y1 + 2, x1 - 3, y1 - 2]];
UNIQUE["Pale Sun Cleric"].search = { loop: true, frames: [
  { head: [1, 0], recolor: { e: "#ffffff" }, vfx: BEAM(30, 12), glow: 1, ms: 260 },
  { head: [1, 1], recolor: { e: "#ffffff" }, vfx: BEAM(31, 22), glow: 1, ms: 260 },
  { head: [1, 1], recolor: { e: "#ffffff" }, vfx: BEAM(29, 32), glow: 1, ms: 360 },
  { head: [1, 1], blink: 1, ms: 120 },
  { head: [-1, 0], recolor: { e: "#ffffff" }, vfx: BEAM_L(0, 12), glow: 1, ms: 260 },
  { head: [-1, 1], recolor: { e: "#ffffff" }, vfx: BEAM_L(-1, 22), glow: 1, ms: 260 },
  { head: [-1, 1], recolor: { e: "#ffffff" }, vfx: BEAM_L(1, 32), glow: 1, ms: 360 },
  { ms: 300 },
] };
const AMBER = "#ffb347", BANG = ["bang", 13, -8];
UNIQUE["Pale Sun Cleric"].approval = { loop: true, frames: [
  { dy: -1, lean: 1, fx: [BANG], recolor: { O: AMBER }, glow: 1, ms: 110 },
  { lean: 1, fx: [BANG], recolor: { O: AMBER, S: AMBER }, vfx: [["dots", AMBER, 13, -3, 8, -2, 18, -2]], glow: 1, ms: 380 },
  { lean: 1, fx: [BANG], recolor: { O: "#6b5a3a" }, ms: 260 },
  { lean: 1, fx: [BANG], recolor: { O: AMBER, S: AMBER }, vfx: [["dots", AMBER, 13, -4, 7, -3, 19, -3]], glow: 1, ms: 380 },
  { lean: 1, fx: [BANG], recolor: { O: "#6b5a3a" }, ms: 260 },
  { lean: 1, head: [1, 0], fx: [BANG], recolor: { O: AMBER }, blink: 1, ms: 120 },
] };
// The done keeps the sun and the sigil; the rings round the head go (they were the search's and approval's look).
UNIQUE["Pale Sun Cleric"].done.frames = UNIQUE["Pale Sun Cleric"].done.frames.map((f) => (f.vfx ? { ...f, vfx: f.vfx.filter((v) => !(v[0] === "ring" && v[2] === 3)) } : f));

// Refinements: each clip its own light, none borrowing another's look.
const C = UNIQUE["Pale Sun Cleric"];
// Idle: a moth of light flutters round him; his head follows it, it rests on the mace and flies off.
const MOTH = (x, y, open) => ["dots", WHITE, x, y, ...(open ? [x - 1, y - 1, x + 1, y - 1] : [x - 1, y, x + 1, y])];
C.idle = { loop: true, frames: idleOf([
  { head: [-1, 0], vfx: [MOTH(3, 2, 1)], ms: 200 },
  { head: [-1, -1], vfx: [MOTH(6, -2, 0)], ms: 200 },
  { head: [0, -1], vfx: [MOTH(12, -4, 1)], ms: 200 },
  { head: [1, -1], vfx: [MOTH(18, -3, 0)], ms: 200 },
  { head: [1, 0], vfx: [MOTH(24, 0, 1)], ms: 200 },
  { head: [1, 0], vfx: [MOTH(24, 5, 0)], recolor: { m: PALE }, ms: 700 },
  { head: [1, 0], blink: 1, vfx: [MOTH(24, 5, 1)], recolor: { m: PALE }, ms: 120 },
  { head: [1, -1], vfx: [MOTH(27, 0, 1)], ms: 180 },
  { head: [1, -1], vfx: [MOTH(30, -5, 0)], ms: 180 },
]) };
// Edit: he writes in the air with the mace; strokes of light become runes, glow, and settle.
const RUNE1 = ["trail", 27, 3, 27, 9, PALE], RUNE2 = ["trail", 29, 3, 32, 9, PALE], RUNE3 = ["trail", 29, 6, 32, 6, PALE];
C.edit = { loop: true, frames: [
  { gear: [1, -1], vfx: [["dots", WHITE, 27, 3]], ms: 180 },
  { gear: [1, 0], vfx: [RUNE1], ms: 180 },
  { gear: [2, -1], vfx: [RUNE1, ["dots", WHITE, 29, 3]], ms: 180 },
  { gear: [2, 0], vfx: [RUNE1, RUNE2], ms: 180 },
  { gear: [1, 0], vfx: [RUNE1, RUNE2, RUNE3], ms: 220 },
  { vfx: [["trail", 27, 3, 27, 9, WHITE], ["trail", 29, 3, 32, 9, WHITE], ["trail", 29, 6, 32, 6, WHITE]], recolor: { S: "#ffffff" }, glow: 1, ms: 260 },
  { vfx: [["dots", GOLD, 27, 5, 30, 6, 32, 8]], ms: 200 },
] };
// Threat: wrath. The mace points straight at us, the halo burns red, the eyes too, and he trembles.
const WRATH = { O: "#ff6a3a", e: "#ff3a2a", E: "#ff3a2a" };
C.threat = { loop: true, frames: [
  { drop: MACE, draw: CM(25.5, 15, 0), lean: 1, recolor: WRATH, glow: 1, ms: 420 },
  { drop: MACE, draw: CM(25.5, 15, 0), lean: 1, recolor: WRATH, dx: 1, fx: [["vein", 20, -4]], glow: 1, ms: 90 },
  { drop: MACE, draw: CM(25.5, 15, 0), lean: 1, recolor: WRATH, dx: -1, fx: [["vein", 20, -4]], glow: 1, ms: 90 },
  { drop: MACE, draw: CM(25.5, 15, 0), lean: 1, recolor: { ...WRATH, O: "#ffb347" }, vfx: [["burst", 34, 15, 2, "#ff6a3a"]], glow: 1, ms: 300 },
] };
// Gape: a vulture's gape is a yawn here: head back, eyes shut, the halo droops, a breath of mist.
C.gape = { loop: true, frames: [
  { head: [0, -1], lean: -1, blink: 1, ms: 300 },
  { head: [0, -1], lean: -1, blink: 1, lift: HALO(1), vfx: [["puff", 23, 1, 1]], ms: 380 },
  { head: [0, -1], lean: -1, blink: 1, lift: HALO(1), vfx: [["puff", 25, -1, 2]], recolor: { O: "#a08850" }, ms: 420 },
  { head: [0, -1], blink: 1, vfx: [["puff", 27, -3, 1]], ms: 260 },
  { band: 1, ms: 200 }, { blink: 1, ms: 120 }, { ms: 600 },
] };
// Fly: he grows wings of light and beats them; they lift him, then fold and he settles.
const WING_UP = ["WW.......", "PWW......", ".PPWW....", "..PPPWW..", "...PPPWWW", "....PPPPW"], WING_DOWN = [...WING_UP].reverse();
const mirror = (rows) => rows.map((r) => [...r].reverse().join(""));
const wings = (up, dy) => [...pix(-5, 6 + dy, up ? WING_UP : WING_DOWN, { W: WHITE, P: PALE }), ...pix(22, 6 + dy, mirror(up ? WING_UP : WING_DOWN), { W: WHITE, P: PALE })];
C.fly = { loop: true, frames: [
  { vfx: wings(false, 2), recolor: { O: PALE }, glow: 1, ms: 160 },
  { dy: -2, vfx: wings(true, 0), recolor: { O: WHITE }, glow: 1, ms: 140 },
  { dy: -4, vfx: wings(false, -2), recolor: { O: WHITE }, glow: 1, ms: 140 },
  { dy: -6, vfx: wings(true, -4), recolor: { O: WHITE }, glow: 1, ms: 140 },
  { dy: -6, vfx: wings(false, -4), recolor: { O: WHITE }, glow: 1, ms: 140 },
  { dy: -5, vfx: [...wings(true, -3), ["dots", PALE, 2, 30, 24, 29]], recolor: { O: PALE }, ms: 180 },
  { dy: -3, vfx: wings(false, -1), ms: 180 },
  { dy: -1, vfx: [["dots", PALE, 3, 12, 23, 12]], ms: 160 },
  { band: 1, vfx: [["puff", 6, 34, 1], ["puff", 20, 34, 1]], ms: 200 }, { ms: 500 },
] };
// Question: the "?" bobs over his head while he tilts one way, then the other, the halo flickering.
C.question = { loop: true, frames: [
  { head: [1, 0], fx: [["ask", 12, -7, GOLD]], recolor: { O: PALE }, ms: 420 },
  { head: [1, 0], fx: [["ask", 12, -8, PALE]], ms: 300 },
  { head: [-1, 0], fx: [["ask", 12, -7, GOLD]], recolor: { O: PALE }, ms: 420 },
  { head: [-1, 0], fx: [["ask", 12, -8, PALE]], blink: 1, ms: 120 },
  { head: [-1, 0], fx: [["ask", 12, -7, GOLD]], ms: 300 },
] };
// Hello: the blessing keeps its star and light rain; the ring round the head goes (it is the done's no more, nor anyone's).
C.hello = { loop: true, frames: [...HELLO["Pale Sun Cleric"].map((f) => (f.vfx ? { ...f, vfx: f.vfx.filter((v) => v[0] !== "ring") } : f)), { ms: 1200 }] };
