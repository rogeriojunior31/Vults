// The Alphas' newer clips: plan, subagent and web, which the island gained after their first set. Each
// warrior keeps his own world: steel and crows, fire, the hunt, holy light, bone, the stars.
// A bird with its wings up or down, 7 px across: wings in `c`, body in `c2`. Big enough to read at 1x.
const flap = (x, y, up, c, c2 = c) => pix(x, y, up ? ["cc...cc", ".cc.cc.", "..bbb..", "...b..."] : ["..bbb..", ".ccbcc.", "cc...cc"], { c, b: c2 });
// The first `of` of `n` points round an ellipse, from its left end and round the front.
const ellipse = (cx, cy, rx, ry, n, of) => Array.from({ length: Math.min(of, n) }, (_, i) => {
  const a = Math.PI - (i / n) * Math.PI * 2;
  return [Math.round(cx + Math.cos(a) * rx), Math.round(cy - Math.sin(a) * ry)];
}).flat();

{
  const NAME = "Carrion Knight";
  const CROW = "#6a6478", CROW2 = "#2a2630", RED = "#c8402a", BONE = "#e8e0c8";
  const DIRT = [[21, 33, 25, 33], [25, 33, 27, 31], [27, 31, 31, 31], [31, 31, 33, 33]];
  const banner = pix(32, 27, ["rr", "rr", "r.", "w.", "w.", "w."], { r: RED, w: "#86603a" });
  const horn = pix(22, 5, ["bb...", "bbbb.", ".bbbb", "...bb"], { b: BONE });
  Object.assign(UNIQUE[NAME], {
    // Planning: he scratches the battle lines into the dirt with a gauntlet, and plants a red pennon.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => ({
      head: [1, 2], drop: RH, draw: kHand(DIRT[n - 1][2], 30), blink: k === 4 ? 1 : 0,
      vfx: [...DIRT.slice(0, n).map(([a, b, c, d]) => ["trail", a, b, c, d, "#8a7a5a"]), ["dots", "#8a7a5a", ...DIRT.slice(0, n).flatMap(([a, b, c, d]) => [a, b, c, d])], ...(k === 4 ? banner : [])],
      recolor: k === 4 ? { y: "#ffe7a0" } : {}, ms: k === 3 ? 400 : 260,
    })) },
    // A helper: a carrion crow drops off his pauldron and flies away on his errand.
    subagent: { loop: true, frames: [
      { head: [0, -1], vfx: flap(19, 8, false, CROW, CROW2), ms: 200 },
      { head: [0, -1], vfx: flap(22, 4, true, CROW, CROW2), fx: [["note", 26, -5, STEEL]], ms: 140 },
      { head: [1, -1], vfx: flap(25, 0, false, CROW, CROW2), ms: 140 },
      { head: [1, -1], vfx: flap(26, -5, true, CROW, CROW2), ms: 140 },
      { head: [1, -1], vfx: flap(28, -8, false, CROW, CROW2), ms: 140 },
      { blink: 1, ms: 300 },
    ] },
    // The web: he winds a war horn; the call rolls out, and far off another horn answers.
    web: { loop: true, frames: [
      { drop: RH, draw: kHand(21, 7), vfx: horn, ms: 220 },
      { drop: RH, draw: kHand(21, 7), vfx: [...horn, ["arc", 27, 6, 3, -50, 50, STEEL, 1]], recolor: { y: "#ffe7a0" }, ms: 180 },
      { drop: RH, draw: kHand(21, 7), vfx: [...horn, ["arc", 27, 6, 6, -50, 50, STEEL2, 1]], ms: 180 },
      { head: [1, 0], vfx: [["arc", 40, 2, 8, 150, 210, STEEL2, 1]], ms: 220 },
      { head: [1, 0], vfx: [["arc", 40, 2, 6, 150, 210, STEEL, 1]], fx: [["note", 28, -6, EMBER]], ms: 320 },
      { blink: 1, ms: 200 },
    ] },
  });
}

{
  const NAME = "Ash Pyromancer";
  const imp = (x, y, k) => pix(x, y, k ? [".Y.", "OWO", "O.O"] : [".Y.", "OWO", ".O."], { Y: FIRE, O: EMB, W: "#fff1a8" });
  Object.assign(UNIQUE[NAME], {
    // Planning: a ring of fire runes written round him on the ground, then it catches.
    plan: { loop: true, frames: [4, 8, 12, 16, 16].map((n, k) => ({
      head: [0, 2], vfx: [["dots", k === 4 ? FIRE : EMB, ...ellipse(14, 34, 11, 2, 16, n)], ...(k === 4 ? [["dots", "#fff1a8", 3, 34, 25, 34, 14, 36]] : [])],
      lamp: k === 4 ? { x: 14, y: 34, r: 12, c: "#ffa040" } : null, blink: k === 4 ? 0 : 1, ms: k === 4 ? 420 : 240,
    })) },
    // A helper: a little fire imp hops out of the flame on his staff and runs off.
    subagent: { loop: true, frames: [
      { recolor: { O: "#fbb43a", Y: "#fff1a8" }, glow: 1, ms: 200 },
      { vfx: imp(26, 12, 0), ms: 130 },
      { vfx: imp(27, 19, 1), ms: 130 },
      { vfx: imp(28, 26, 0), ms: 130 },
      { vfx: [...imp(29, 32, 1), ["dots", ASH, 27, 34]], ms: 130 },
      { vfx: [...imp(32, 32, 0), ["dots", SMOKE, 30, 33]], ms: 130 },
      { head: [1, 0], ms: 300 },
    ] },
    // The web: he sends a flare up off the staff; it bursts, and a far fire answers it.
    web: { loop: true, frames: [
      { gear: [0, -1], recolor: { O: "#fbb43a", Y: "#fff1a8" }, glow: 1, ms: 200 },
      { vfx: [["trail", 25, 1, 27, -6, FIRE]], ms: 90 },
      { vfx: [["burst", 27, -6, 3, EMB]], lamp: { x: 27, y: -6, r: 10, c: "#ffa040" }, ms: 220 },
      { head: [1, -1], vfx: [["dots", ASH, 26, -3, 28, -1]], ms: 300 },
      { head: [1, -1], vfx: [["dots", CRIMSON, 33, 2], ["dots", FIRE, 33, 1]], ms: 160 },
      { head: [1, -1], vfx: [["dots", EMB, 33, 2, 32, 1, 34, 1], ["dots", "#fff1a8", 33, 0]], fx: [["star", 31, -4, FIRE]], ms: 360 },
      { blink: 1, ms: 200 },
    ] },
  });
}

{
  const NAME = "Dusk Hunter";
  const DOG = { d: "#6a4a2a", D: "#9a6a3a", k: "#1a1014" };
  const hound = (x, k) => pix(x, 30, k ? ["....dk", "dddddd", "d.d.d."] : ["....dk", "dddddd", ".d.d.d"], DOG);
  const HAWK = "#7a5a3a", HAWK2 = "#e8dcb8";
  const PRINTS = [[20, 34], [23, 33], [26, 34], [29, 33], [32, 34]];
  Object.assign(UNIQUE[NAME], {
    // Planning: he reads the tracks on the ground one by one and marks where the quarry went.
    plan: { loop: true, frames: [1, 2, 3, 4, 5, 5].map((n, k) => ({
      drop: FREE, head: [1, 2], draw: hArm(PRINTS[n - 1][0] - 2, 28),
      vfx: [["dots", "#a8946a", ...PRINTS.slice(0, n).flatMap(([x, y]) => [x, y, x + 1, y])], ...(k === 5 ? [["dots", "#c8463a", 33, 31, 33, 32, 34, 31]] : [])],
      blink: k === 5 ? 1 : 0, ms: k === 4 ? 400 : 240,
    })) },
    // A helper: a whistle, and his hound bolts off on the scent.
    subagent: { loop: true, frames: [
      { head: [1, 0], fx: [["note", 22, -5, LEAF]], ms: 220 },
      { head: [1, 1], vfx: hound(0, 0), ms: 120 },
      { head: [1, 1], vfx: hound(8, 1), ms: 120 },
      { head: [1, 1], vfx: hound(16, 0), ms: 120 },
      { head: [1, 0], vfx: hound(23, 1), ms: 120 },
      { head: [1, 0], vfx: [...hound(29, 0), ["dots", GRASS, 27, 33]], ms: 160 },
      { blink: 1, ms: 300 },
    ] },
    // The web: the hawk goes up off his glove to scout, circles high and comes back with what it saw.
    web: { loop: true, frames: [
      { drop: FREE, draw: hArm(7, 9), vfx: flap(6, 6, true, HAWK, HAWK2), ms: 200 },
      { drop: FREE, draw: hArm(7, 9), vfx: flap(9, 0, false, HAWK, HAWK2), ms: 140 },
      { head: [0, -1], vfx: flap(16, -5, true, HAWK, HAWK2), ms: 160 },
      { head: [1, -1], vfx: flap(26, -6, false, HAWK, HAWK2), ms: 200 },
      { head: [1, -1], vfx: flap(22, -2, true, HAWK, HAWK2), ms: 160 },
      { drop: FREE, draw: hArm(7, 9), vfx: flap(6, 5, false, HAWK, HAWK2), fx: [["star", 12, 0, SUNSET]], ms: 300 },
      { blink: 1, ms: 200 },
    ] },
  });
}

{
  const NAME = "Pale Sun Cleric";
  const NOHAND = { chars: "n", rows: [17, 18], cols: [3, 5] };
  const cHand = (x, y) => [["arm", 5, 12, x, y, "robe"], ["hand", x, y, "leather"]];
  const candleAt = (x, lit) => pix(x, 30, lit ? [".o.", ".y.", ".w.", ".w."] : ["...", "...", ".w.", ".w."], { o: "#ff8a3a", y: "#ffd25a", w: "#e8e0c8" });
  const SPOTS = [22, 25, 28, 31];
  Object.assign(UNIQUE[NAME], {
    // Planning: candles set out in a row and lit one by one, then the sigil wakes under him.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => ({
      head: [1, 2], drop: NOHAND, draw: cHand(SPOTS[n - 1] + 1, 28),
      vfx: [...SPOTS.flatMap((x, i) => candleAt(x, i < n)), ...(k === 4 ? SIGIL(10, GOLD) : [])],
      lamp: { x: SPOTS[n - 1] + 1, y: 30, r: 7 + n, c: "#ffb050" }, recolor: k === 4 ? { O: "#fff1a8" } : {}, ms: k === 3 ? 400 : 260,
    })) },
    // A helper: a white dove lifts off his open hand and flies off with the message.
    subagent: { loop: true, frames: [
      { drop: NOHAND, draw: cHand(4, 8), vfx: flap(2, 5, false, WHITE, PALE), recolor: { O: "#fff1a8" }, ms: 220 },
      { drop: NOHAND, draw: cHand(4, 7), vfx: flap(4, 0, true, WHITE, PALE), ms: 150 },
      { head: [0, -1], vfx: flap(10, -4, false, WHITE, PALE), ms: 150 },
      { head: [0, -1], vfx: flap(18, -6, true, WHITE, PALE), ms: 150 },
      { head: [1, -1], vfx: flap(26, -8, false, WHITE, PALE), ms: 150 },
      { blink: 1, ms: 300 },
    ] },
    // The web: a prayer goes up as a column of light; the answer comes back down and the halo flares.
    web: { loop: true, frames: [
      { head: [0, -1], blink: 1, recolor: { O: "#fff1a8" }, ms: 260 },
      { head: [0, -1], blink: 1, vfx: [["pillar", 12, 15, -8, -1]], lamp: { x: 13, y: -4, r: 8, c: "#fff1a8" }, ms: 160 },
      { head: [0, -1], blink: 1, vfx: [["pillar", 11, 16, -8, -3]], ms: 160 },
      { head: [0, -1], vfx: [["dots", PALE, 13, -7, 14, -5, 13, -3]], ms: 200 },
      { recolor: { O: "#ffffff", S: "#ffffff" }, glow: 1, fx: [["star", 9, -4, PALE], ["star", 19, -3, PALE]], lamp: { x: 13, y: 2, r: 12, c: "#fff1a8" }, ms: 360 },
      { ms: 240 },
    ] },
  });
}

{
  const NAME = "Ossuary Sentinel";
  const bone = (x, y) => ["dots", BONEW, x, y, x + 1, y, x + 2, y, x, y - 1, x + 2, y + 1];
  const SKULLS = [[22, 32], [26, 30], [30, 32]];
  const skull = (x, y) => pix(x, y, [".bb.", "bkbk", ".bb."], { b: BONEW, k: INK });
  const beetle = (x, k) => pix(x, 32, k ? [".SS.", "ssss", "s..s"] : [".SS.", "ssss", ".ss."], { s: SOULD, S: SOUL });
  Object.assign(UNIQUE[NAME], {
    // Planning: he lays bones out on the ground in a pattern only the dead read, and the eyes flare.
    plan: { loop: true, frames: [1, 2, 3, 3].map((n, k) => ({
      head: [1, 2], hide: "n", draw: sArm(SKULLS[n - 1][0], 28), vfx: [SHAFT, ...SKULLS.slice(0, n).map(([x, y]) => bone(x, y)), ...(k === 3 ? skull(25, 26) : [])],
      recolor: k === 3 ? { e: GLARE } : {}, glow: k === 3 ? 1 : 0, ms: k === 3 ? 500 : 280,
    })) },
    // A helper: a grave beetle crawls out from under the shield and scuttles off.
    subagent: { loop: true, frames: [
      { head: [1, 1], vfx: beetle(22, 0), ms: 200 },
      { head: [1, 1], vfx: beetle(25, 1), ms: 160 },
      { head: [1, 1], vfx: beetle(28, 0), ms: 160 },
      { head: [1, 1], vfx: beetle(31, 1), ms: 160 },
      { blink: 1, ms: 300 },
    ] },
    // The web: the soul-lights in the shield's face go out one way and come back the other.
    web: { loop: true, frames: [
      { recolor: { E: SOUL }, ms: 200 },
      { recolor: { E: SOUL }, vfx: [["arc", 17, 21, 9, -40, 40, SOUL, 1]], ms: 160 },
      { recolor: { E: SOULD }, vfx: [["arc", 17, 21, 13, -40, 40, SOULD, 1]], ms: 160 },
      { recolor: { E: SOULD }, vfx: [["dots", SOUL, 33, 18, 32, 24]], ms: 220 },
      { recolor: { E: "#ffffff", e: GLARE }, glow: 1, vfx: [["arc", 17, 21, 10, 140, 220, SOUL, 1]], ms: 300 },
      { blink: 1, ms: 200 },
    ] },
  });
}

{
  const NAME = "Vesper Astromancer";
  const STAR_ = "#fff6c8", SKY = "#7cc4ff", SKYD = "#3a6ad0";
  const NOHAND = { chars: "n", rows: [20, 21], cols: [2, 4] };
  const aHand = (x, y) => [["arm", 4, 15, x, y, "nightD"], ["hand", x, y, "leather"]];
  const STARS = [[12, -2], [17, -5], [22, -3], [27, -6], [31, -2]];
  const wisp = (x, y, k) => ["dots", k ? STAR_ : SKY, x, y, x - 1, y, x + 1, y, x, y - 1, x, y + 1];
  Object.assign(UNIQUE[NAME], {
    // Planning: he joins the stars into a constellation, point by point, the last one brightest.
    plan: { loop: true, frames: [1, 2, 3, 4, 5, 5].map((n, k) => ({
      head: [1, -1], drop: NOHAND, draw: aHand(STARS[n - 1][0] - 9, STARS[n - 1][1] + 9),
      vfx: [...STARS.slice(1, n).map(([x, y], i) => ["trail", STARS[i][0], STARS[i][1], x, y, SKYD]), ["dots", STAR_, ...STARS.slice(0, n).flat()], ...(k === 5 ? [wisp(31, -2, 1)] : [])],
      blink: k === 5 ? 1 : 0, ms: k === 4 ? 420 : 240,
    })) },
    // A helper: a little star comes out of the orb on his staff and drifts away.
    subagent: { loop: true, frames: [
      { recolor: { O: "#ffffff" }, glow: 1, lamp: { x: 25, y: 3, r: 10, c: SKY }, ms: 220 },
      { vfx: [wisp(27, 6, 0)], ms: 140 },
      { vfx: [wisp(29, 10, 1)], ms: 140 },
      { vfx: [wisp(31, 14, 0), ["dots", SKYD, 28, 9]], ms: 140 },
      { vfx: [wisp(33, 18, 1), ["dots", SKYD, 30, 13]], ms: 140 },
      { head: [1, 0], ms: 300 },
    ] },
    // The web: a beam of starlight up from the orb; far away, a star blinks back.
    web: { loop: true, frames: [
      { gear: [0, -1], recolor: { O: "#ffffff" }, glow: 1, ms: 200 },
      { gear: [0, -1], vfx: [["trail", 25, 0, 25, -8, SKY]], lamp: { x: 25, y: -3, r: 8, c: SKY }, ms: 140 },
      { gear: [0, -1], vfx: [["trail", 25, 0, 25, -8, STAR_], ["trail", 26, 0, 26, -8, SKYD]], ms: 140 },
      { head: [1, -1], ms: 260 },
      { head: [1, -1], vfx: [wisp(33, -5, 0)], ms: 160 },
      { head: [1, -1], vfx: [wisp(33, -5, 1)], fx: [["star", 30, -8, STAR_]], recolor: { e: STAR_ }, ms: 360 },
      { blink: 1, ms: 200 },
    ] },
  });
}
