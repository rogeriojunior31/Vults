// The Dusk Hunter's own clips. His gifts are the hunt: the crossbow, the hat, the trail, the dusk he is
// named for. Every clip uses one of them, so each reads at a glance.
const LEAF = "#c08a3a", GRASS = "#8a9a50", DUSKV = "#6c5a7c", PAPER = "#e8dcb8", JERKY = "#9a2a28", SUNSET = "#ec6a1e";
const HHAT = (dy, dx = 0) => ({ chars: "Hbq", rows: [0, 6], dy, dx });
// His free (left) hand leaves the stock and does something else.
const FREE = { chars: "n", cols: [9, 12], rows: [17, 19] };
const hArm = (hx, hy) => [["arm", 8, 13, hx, hy, "moss"], ["hand", hx, hy, "leather"]];
const stalk = (up) => ["dots", GRASS, 21, 9, 22, up ? 8 : 9, 23, up ? 7 : 9, 24, up ? 6 : 10];
const poster = (x) => pix(x, 12, ["pppppp", "p.rr.p", "prkkrp", "p.kk.p", "pr..rp", "plplpp", "pppppp"], { p: PAPER, r: "#c8463a", k: "#3a2418", l: "#a08a60" });
const morsel = (x, y) => ["dots", JERKY, x, y, x + 1, y];
const LANTERN = (x, y, lit) => pix(x, y, [".m.", "mym", "yWy", "mym"], { m: "#4a505e", y: lit ? "#fbb43a" : "#c08a3a", W: lit ? "#fff1a8" : "#fbb43a" });
const SUNDISK = [...pix(32, 29, ["....ooooo....", "..ooyyyyyoo..", ".oyyyWWWyyyo.", "oyyWWWWWWWyyo", "oyWWWWWWWWWyo", "~~~~~~~~~~~~~"], { o: "#a8261a", y: SUNSET, W: "#fbb43a", "~": "#5e1a22" }), ["dots", "#5e1a22", 26, 34, 28, 34, 30, 34, 46, 34, 48, 34, 50, 34]]; // the horizon it sets behind

UNIQUE["Dusk Hunter"] = {
  // Thinking: he chews a stalk of grass, its tip bobbing while he works it out.
  think: { loop: true, frames: [
    { head: [0, 1], vfx: [stalk(true)], ms: 420 },
    { head: [0, 1], vfx: [stalk(false)], ms: 380 },
    { head: [0, 1], band: 1, vfx: [stalk(true)], ms: 420 },
    { head: [0, 1], blink: 1, vfx: [stalk(true)], ms: 140 },
    { head: [0, 1], vfx: [stalk(false)], ms: 500 },
  ] },
  // Reading: a wanted poster held out in his free hand; he studies it, then looks up the trail.
  read: { loop: true, frames: [
    { drop: FREE, head: [0, 1], draw: hArm(13, 19), vfx: poster(11), ms: 700 },
    { drop: FREE, head: [0, 1], draw: hArm(13, 19), vfx: poster(11), ms: 700 },
    { drop: FREE, head: [0, 1], blink: 1, draw: hArm(13, 19), vfx: poster(11), ms: 120 },
    { drop: FREE, head: [1, 1], draw: hArm(13, 19), vfx: poster(11), ms: 500 },
  ] },
  // Asking: he pushes the hat back and scratches under it.
  question: { loop: true, frames: [
    { lift: HHAT(-2, -1), drop: FREE, draw: hArm(8, 6), fx: [["ask", 12, -7, LEAF]], ms: 200 },
    { lift: HHAT(-2, -1), drop: FREE, draw: hArm(9, 7), fx: [["ask", 12, -7, LEAF]], ms: 200 },
    { lift: HHAT(-2, -1), drop: FREE, draw: hArm(8, 6), head: [1, 0], fx: [["ask", 12, -7, LEAF]], ms: 200 },
    { lift: HHAT(-2, -1), drop: FREE, draw: hArm(9, 7), head: [1, 0], fx: [["ask", 12, -8, LEAF]], ms: 200 },
    { lift: HHAT(-1), head: [1, 0], blink: 1, fx: [["ask", 12, -7, LEAF]], ms: 400 },
  ] },
  // Listening: he kneels and puts his ear to the ground; the footfalls come up through it.
  listen: { loop: true, frames: [
    { sink: { by: 6 }, lean: 1, head: [2, 3], ms: 300 },
    { sink: { by: 6 }, lean: 1, head: [2, 3], vfx: [["arc", 36, 35, 3, 180, 270, LEAF, 1]], ms: 260 },
    { sink: { by: 6 }, lean: 1, head: [2, 3], vfx: [["arc", 36, 35, 3, 180, 270, LEAF, 1], ["arc", 36, 35, 6, 185, 265, "#86603a", 1]], ms: 260 },
    { sink: { by: 6 }, lean: 1, head: [2, 3], blink: 1, vfx: [["arc", 36, 35, 6, 185, 265, "#86603a", 1]], ms: 160 },
    { sink: { by: 6 }, lean: 1, head: [2, 3], ms: 400 },
  ] },
  // Speaking: he talks with the crossbow, pointing it as he makes each point.
  speak: { loop: true, frames: [
    { gear: [1, -1], fx: [["talk", 21, -5, "#d4ccb2"]], ms: 170 },
    { band: 1, fx: [["talk", 21, -5, "#d4ccb2"]], ms: 140 },
    { gear: [1, -2], fx: [["talk", 21, -5, "#d4ccb2"]], ms: 170 },
    { blink: 1, ms: 110 }, { ms: 300 },
  ] },
  // Dancing: he flips his hat up, steps under it and catches it on his head.
  dance: { loop: true, frames: [
    { band: 1, ms: 160 },
    { lift: HHAT(-4, 1), dx: -1, ms: 160 },
    { lift: HHAT(-7, 2), dx: -1, vfx: [["dots", LEAF, 2, 34, 4, 34]], ms: 180 },
    { lift: HHAT(-7, -1), dx: 1, ms: 180 },
    { lift: HHAT(-4, -1), dx: 1, vfx: [["dots", LEAF, 18, 34, 20, 34]], ms: 160 },
    { lift: HHAT(-1), ms: 120 },
    { band: 1, blink: 1, ms: 300 },
  ] },
  // Swallowing: he tosses a strip of jerky up and catches it in his beak, and down it goes.
  swallow: { loop: false, frames: [
    { drop: FREE, draw: hArm(16, 11), vfx: [morsel(17, 10)], ms: 200 },
    { drop: FREE, draw: hArm(15, 9), head: [0, -1], vfx: [morsel(21, 2)], ms: 160 },
    { head: [0, -1], vfx: [morsel(22, -2)], ms: 160 },
    { head: [1, -1], vfx: [morsel(21, 3)], ms: 140 },
    { head: [1, 0], band: 1, ms: 200 },
    { band: 1, vfx: [["dots", JERKY, 19, 12]], ms: 220 },
    { blink: 1, ms: 160 }, { ms: 400 },
  ] },
  // Preening: he dusts off his hat brim and straightens the feather in its band.
  preen: { loop: false, frames: [
    { lift: HHAT(-1), drop: FREE, head: [0, 1], draw: hArm(6, 5), ms: 200 },
    { lift: HHAT(-1), drop: FREE, head: [0, 1], draw: hArm(12, 5), vfx: [["puff", 12, 3, 1]], ms: 200 },
    { lift: HHAT(-1), drop: FREE, head: [0, 1], draw: hArm(18, 5), vfx: [["puff", 18, 3, 1]], ms: 200 },
    { lift: HHAT(-1), drop: FREE, head: [0, 1], draw: hArm(8, 2), recolor: { q: "#86603a" }, ms: 260 },
    { blink: 1, ms: 160 }, { ms: 400 },
  ] },
  // Startled: he jumps, the hat leaves his head, and the crossbow snaps up to the sky.
  startle: { loop: false, frames: [
    { dy: -2, lift: HHAT(-4), gear: [0, -4], fx: [["bang", 12, -8]], ms: 120 },
    { dy: -1, lift: HHAT(-3), gear: [0, -4], fx: [["bang", 12, -7]], ms: 160 },
    { lift: HHAT(-1), gear: [0, -3], head: [1, 0], ms: 240 },
    { gear: [0, -3], head: [-1, 0], ms: 240 },
    { blink: 1, ms: 160 }, { ms: 400 },
  ] },
  // Basking: the sun goes down behind him; he tips the brim against it and enjoys the dusk.
  sun: { loop: true, frames: [
    { lift: HHAT(1), head: [0, 1], blink: 1, vfx: SUNDISK, lamp: { x: 38, y: 31, r: 20, c: "#ff8040" }, glow: 1, ms: 800 },
    { lift: HHAT(1), head: [0, 1], blink: 1, band: 1, vfx: [...SUNDISK, ["dots", DUSKV, 1, -4, 9, -6, 24, -5]], lamp: { x: 38, y: 31, r: 19, c: "#ff7040" }, glow: 1, ms: 800 },
  ] },
  // Threatening: the brim comes down, only his eyes show red under it, and he takes aim at us.
  threat: { loop: true, frames: [
    { lift: HHAT(1), head: [0, 1], gear: [1, -1], lean: 1, recolor: { e: "#ff4a3a" }, ms: 500 },
    { lift: HHAT(1), head: [0, 1], gear: [1, -1], lean: 1, recolor: { e: "#ff4a3a", T: "#ffffff" }, fx: [["vein", 20, -5]], glow: 1, ms: 160 },
    { lift: HHAT(1), head: [0, 1], gear: [1, -1], lean: 1, dx: 1, recolor: { e: "#ff4a3a" }, ms: 80 },
    { lift: HHAT(1), head: [0, 1], gear: [1, -1], lean: 1, recolor: { e: "#ff4a3a" }, ms: 400 },
  ] },
  // Gaping: a yawn so big the hat slides down over his eyes; he pushes it back up.
  gape: { loop: true, frames: [
    { head: [0, -1], lean: -1, blink: 1, ms: 300 },
    { head: [0, -1], lean: -1, blink: 1, lift: HHAT(2), ms: 400 },
    { lift: HHAT(3), blink: 1, ms: 300 },
    { lift: HHAT(1), drop: FREE, draw: hArm(10, 4), ms: 200 },
    { ms: 140 }, { blink: 1, ms: 120 }, { ms: 500 },
  ] },
  // Editing: he whittles a new bolt, knife to the shaft, shavings curling off and falling.
  edit: { loop: true, frames: [
    { drop: FREE, head: [-1, 2], draw: [...hArm(2, 19), ["bolt", -1, 20]], vfx: [["dots", "#d4d4da", 2, 18, 3, 18]], ms: 160 },
    { drop: FREE, head: [-1, 2], draw: [...hArm(3, 19), ["bolt", -1, 20]], vfx: [["dots", "#d4d4da", 3, 18, 4, 18], ["dots", "#ab8456", 2, 22]], ms: 160 },
    { drop: FREE, head: [-1, 2], draw: [...hArm(2, 19), ["bolt", -1, 20]], vfx: [["dots", "#d4d4da", 2, 18, 3, 18], ["dots", "#ab8456", 1, 27, 3, 23]], ms: 160 },
    { drop: FREE, head: [-1, 2], draw: [...hArm(3, 19), ["bolt", -1, 20]], vfx: [["dots", "#d4d4da", 3, 18, 4, 18], ["dots", "#ab8456", 2, 24, 1, 32]], ms: 160 },
    { drop: FREE, head: [-1, 2], blink: 1, draw: [...hArm(2, 19), ["bolt", -1, 20]], vfx: [["dots", "#ab8456", 1, 35, 3, 35, 2, 34]], ms: 200 },
  ] },
  // Approval: he lifts his lantern to see us better, and waits, the light swinging gently.
  approval: { loop: true, frames: [
    { dy: -1, drop: FREE, draw: hArm(1, 0), vfx: LANTERN(-1, 1, true), fx: [["bang", 0, -7, "#fbb43a"]], lamp: { x: 0, y: 3, r: 14, c: "#ffb050" }, ms: 120 },
    { drop: FREE, head: [-1, 0], draw: hArm(1, 0), vfx: LANTERN(-1, 1, true), fx: [["bang", 0, -7, "#fbb43a"]], lamp: { x: 0, y: 3, r: 14, c: "#ffb050" }, glow: 1, ms: 420 },
    { drop: FREE, head: [-1, 0], draw: hArm(0, 0), vfx: LANTERN(-2, 1, true), fx: [["bang", 0, -7, "#fbb43a"]], lamp: { x: -1, y: 3, r: 14, c: "#ffb050" }, glow: 1, ms: 420 },
    { drop: FREE, head: [-1, 0], draw: hArm(1, 0), vfx: LANTERN(-1, 1, false), fx: [["bang", 0, -7, "#fbb43a"]], lamp: { x: 0, y: 3, r: 12, c: "#ffb050" }, ms: 420 },
    { drop: FREE, head: [-1, 0], blink: 1, draw: hArm(2, 0), vfx: LANTERN(0, 1, true), fx: [["bang", 0, -7, "#fbb43a"]], ms: 120 },
  ] },
};
