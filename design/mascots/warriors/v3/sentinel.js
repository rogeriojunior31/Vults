// The Ossuary Sentinel's own clips. His gifts are the vigil: the skull on his tower shield (it sees,
// whispers and answers with him), the spear, the graves he guards, and the condor's white ruff and wings.
// He never leans or drops his waist: either would split the shield in two.
const SOUL = "#9fe8d0", SOULD = "#5aa890", BONEW = "#f2ecdc", BONEM = "#d4ccb2", BONED = "#a39a80";
const GLARE = "#ff8a6a", BLOOD = "#e8463c", INK = "#2a2228", FLUSH = "#9a3a44";
// The shield's skull, at its cells (vfx ignore the frame's dx/dy, so a moved shield passes its offset).
const EYES = (c, dx = 0, dy = 0, which = "lr") => ["dots", c, ...(which.includes("l") ? [16 + dx, 20 + dy] : []), ...(which.includes("r") ? [18 + dx, 20 + dy] : [])];
// Wide open: two rows of dark mouth, the lower teeth dropped below them.
const GAPE = [["dots", INK, 16, 23, 17, 23, 18, 23, 16, 24, 17, 24, 18, 24], ["dots", BONEM, 16, 25, 18, 25]];
const JAW = (dx = 0, dy = 0) => [["dots", INK, 16 + dx, 23 + dy, 17 + dx, 23 + dy, 18 + dx, 23 + dy], ["dots", BONEM, 16 + dx, 24 + dy, 18 + dx, 24 + dy]];
// His spear hand leaves the shaft: the gap it leaves is filled with the shaft's own wood.
const SHAFT = ["dots", "#86603a", 6, 17, 6, 18];
const sArm = (hx, hy) => [["arm", 7, 13, hx, hy, "black"], ["hand", hx, hy, "leather"]];
// A grave he keeps, with a candle on it: names carved down its face, `lines` of them so far.
const STONE = { g: "#5e5a64", G: "#8e8a96", k: "#3a3640", d: "#3a3a2c" };
const stele = (lines = 3) => pix(29, 20, [
  "..ggg..", ".gGGGg.", "gGGkGGg", "gGkkkGg", "gGGkGGg", "gGGkGGg", "gGGGGGg",
  lines > 0 ? "gGkkkGg" : "gGGGGGg", "gGGGGGg", lines > 1 ? "gGkkGGg" : "gGGGGGg", "gGGGGGg",
  lines > 2 ? "gGkGkGg" : lines > 1.5 ? "gGkGGGg" : "gGGGGGg", "gGGGGGg", "gGGGGGg", "ddddddd", "ddddddd",
], STONE);
const candle = (f) => pix(32, 16, [f ? ".o." : "..o", f ? ".y." : ".y.", ".w.", ".w."], { o: "#ff8a3a", y: "#ffd25a", w: "#e8e0c8" });
const CANDLE_LAMP = { x: 32, y: 17, r: 11, c: "#ffb050" };
// A goblet cut from a skull, wine at its rim.
const goblet = (x, y) => pix(x, y, ["rrrrr", "wkwkw", "wwwww", ".www."], { r: "#8a1a20", w: BONEW, k: INK });
// The condor's wing, opened from the shoulder over the shield to take the sun: black, the white band, the fingered tips.
const WING = (up) => pix(21, up ? 5 : 6, [
  "......mmmmmm........", "....mmkkkkkkmm......", "..mmkkWWWWWkkkmmm.m.", ".mkkWWWWWWWWkkkkkm.m",
  "mkkWWWWWWWkkkkkkk.k.", "kkkkkkkkkkkkkk.k.k.k", up ? ".kkkk.kk.k.k.k......" : ".kkk.kk.k.k.k.k.....", up ? "..k..k..k..........." : "...k..k..k..........",
], { k: "#3b3a46", m: "#55545f", W: "#e8e4dc" });
const PLUME = (y) => ["dots", "#f2f2f6", 25, y, 27, y + 3, 24, y + 6];

UNIQUE["Ossuary Sentinel"] = {
  // Thinking: he looks down to the skull on his shield; its eyes light, and the thought rises out of it to him.
  think: { loop: true, frames: [
    { head: [1, 1], ms: 500 },
    { head: [1, 1], vfx: [EYES(SOUL), ["dots", SOULD, 17, 16]], ms: 380 },
    { head: [1, 1], vfx: [EYES(SOUL), ["dots", SOULD, 17, 16, 18, 13]], fx: [["dot", 18, -2, SOUL]], ms: 380 },
    { head: [1, 1], vfx: [EYES(SOUL), ["dots", SOULD, 18, 13]], fx: [["dot", 18, -2, SOUL], ["dot", 20, -4, SOUL]], ms: 380 },
    { head: [1, 1], vfx: [EYES(SOULD)], fx: [["dot", 18, -2, SOUL], ["dot", 20, -4, SOUL], ["dot", 22, -6, SOUL]], ms: 600 },
    { head: [1, 1], blink: 1, ms: 140 },
  ] },
  // Reading: the names on a grave he keeps, by its candle; his eyes go down the stone.
  read: { loop: true, frames: [
    { head: [1, 0], vfx: [...stele(), ...candle(0)], lamp: CANDLE_LAMP, ms: 600 },
    { head: [1, 1], vfx: [...stele(), ...candle(1)], lamp: CANDLE_LAMP, ms: 600 },
    { head: [1, 1], vfx: [...stele(), ...candle(0)], lamp: CANDLE_LAMP, ms: 500 },
    { head: [1, 1], blink: 1, vfx: [...stele(), ...candle(1)], lamp: CANDLE_LAMP, ms: 120 },
    { head: [1, 0], vfx: [...stele(), ...candle(0), ["dots", SOULD, 33, 13]], lamp: CANDLE_LAMP, ms: 400 },
  ] },
  // Asking: he tilts his head one way, then the other, and the skull looks about with him, one eye at a time.
  question: { loop: true, frames: [
    { head: [-1, 0], vfx: [EYES(SOUL, 0, 0, "l")], fx: [["ask", 13, -7, BONEM]], ms: 420 },
    { head: [-1, 0], blink: 1, vfx: [EYES(SOUL, 0, 0, "l")], fx: [["ask", 13, -7, BONEM]], ms: 120 },
    { head: [1, 0], vfx: [EYES(SOUL, 0, 0, "r")], fx: [["ask", 13, -7, BONEM]], ms: 420 },
    { head: [1, 0], fx: [["ask", 13, -7, BONEM]], ms: 300 },
  ] },
  // Listening: he bends his head to the shield, and the skull whispers up to him.
  listen: { loop: true, frames: [
    { head: [1, 2], vfx: [EYES(SOUL)], ms: 300 },
    { head: [1, 2], vfx: [EYES(SOUL), ...JAW(), ["arc", 17, 19, 3, -150, -30, SOUL, 1]], ms: 260 },
    { head: [1, 2], vfx: [EYES(SOUL), ["arc", 17, 19, 3, -150, -30, SOUL, 1], ["arc", 17, 19, 6, -145, -35, SOULD, 1]], ms: 260 },
    { head: [1, 2], vfx: [EYES(SOUL), ...JAW(), ["arc", 17, 19, 6, -145, -35, SOULD, 1]], ms: 260 },
    { head: [1, 2], blink: 1, vfx: [EYES(SOULD)], ms: 160 },
    { head: [1, 2], vfx: [EYES(SOULD)], ms: 400 },
  ] },
  // Speaking: he and the skull speak as one, its jaw keeping time with his words.
  speak: { loop: true, frames: [
    { vfx: [EYES(SOUL), ...JAW()], fx: [["talk", 22, -3, BONEM]], ms: 170 },
    { vfx: [EYES(SOUL)], fx: [["talk", 22, -3, BONEM]], ms: 140 },
    { vfx: [EYES(SOUL), ...JAW()], fx: [["talk", 22, -3, BONEM]], ms: 170 },
    { blink: 1, vfx: [EYES(SOULD)], ms: 110 }, { ms: 300 },
  ] },
  // Dancing: a dance of the dead. He hops from foot to foot, the shield swings, the skull's jaw chatters.
  dance: { loop: true, frames: [
    { dx: -1, dy: -1, gear: [0, -1], vfx: [EYES(SOUL, -1, -2), ...JAW(-1, -2)], fx: [["note", 6, -5, BONEM]], ms: 200 },
    { vfx: [EYES(SOUL), ["dots", BONEM, 4, 35, 8, 35]], ms: 140 },
    { dx: 1, dy: -1, gear: [0, -1], vfx: [EYES(SOUL, 1, -2), ...JAW(1, -2)], fx: [["note", 24, -5, BONEM]], ms: 200 },
    { vfx: [EYES(SOUL), ["dots", BONEM, 18, 35, 22, 35]], ms: 140 },
  ] },
  // Swallowing: he raises a goblet cut from a skull, drinks with his head thrown back, and lowers it.
  swallow: { loop: false, frames: [
    { hide: "n", draw: sArm(12, 14), vfx: [SHAFT, ...goblet(10, 10)], ms: 260 },
    { hide: "n", draw: sArm(18, 11), vfx: [SHAFT, ...goblet(18, 7)], ms: 200 },
    { hide: "n", head: [-1, -1], blink: 1, draw: sArm(18, 9), vfx: [SHAFT, ...goblet(19, 5), ["dots", "#8a1a20", 23, 9]], ms: 360 },
    { hide: "n", head: [-1, -1], blink: 1, draw: sArm(18, 9), vfx: [SHAFT, ...goblet(19, 5)], ms: 260 },
    { head: [0, 1], ms: 220 },
    { blink: 1, ms: 160 }, { ms: 400 },
  ] },
  // Preening: he fluffs the white ruff round his neck, buries his head in it, and shakes out a feather.
  preen: { loop: false, frames: [
    { head: [0, 1], lift: { chars: "r", rows: [9, 11], dy: -1 }, ms: 240 },
    { head: [-1, 2], lift: { chars: "r", rows: [9, 11], dy: -1 }, ms: 160 },
    { head: [1, 2], lift: { chars: "r", rows: [9, 11], dy: -1 }, vfx: [PLUME(9)], ms: 160 },
    { head: [-1, 2], lift: { chars: "r", rows: [9, 11], dy: -1 }, vfx: [PLUME(12)], ms: 160 },
    { head: [0, 1], vfx: [PLUME(16)], ms: 260 },
    { blink: 1, vfx: [["dots", "#f2f2f6", 26, 34]], ms: 160 }, { ms: 400 },
  ] },
  // Startled: the skull shrieks first, eyes ablaze, and he jumps, his bare head flushing red, shield up.
  startle: { loop: false, frames: [
    { vfx: [EYES(BLOOD), ...JAW()], glow: 1, ms: 120 },
    { dy: -2, gear: [0, -2], recolor: { h: FLUSH }, vfx: [EYES(BLOOD, 0, -4), ...JAW(0, -4)], fx: [["bang", 13, -8]], glow: 1, ms: 140 },
    { dy: -1, gear: [0, -2], recolor: { h: FLUSH }, vfx: [EYES(GLARE, 0, -3)], fx: [["bang", 13, -7]], ms: 200 },
    { gear: [0, -1], recolor: { h: FLUSH }, head: [1, 0], vfx: [EYES(GLARE, 0, -1)], ms: 240 },
    { head: [-1, 0], ms: 240 },
    { blink: 1, ms: 160 }, { ms: 400 },
  ] },
  // Basking: like a condor on a crag, he opens a wing to the sun, eyes shut, and holds it there.
  sun: { loop: true, frames: [
    { head: [0, -1], blink: 1, vfx: [...WING(true)], fx: [["star", 40, -6]], lamp: { x: 40, y: -4, r: 26, c: "#ffd890" }, ms: 900 },
    { head: [0, -1], blink: 1, vfx: [...WING(false)], fx: [["spark", 40, -6]], lamp: { x: 40, y: -4, r: 25, c: "#ffd080" }, ms: 900 },
  ] },
  // Threatening: shield raised, the spear levelled over it at us; the skull glares red and his head flushes.
  threat: { loop: true, frames: [
    { hide: "xpn", gear: [1, -2], draw: SP(9.5, 11, 0), recolor: { h: FLUSH, e: "#ff4a3a" }, vfx: [EYES(BLOOD, 1, -2), ...JAW(1, -2)], ms: 500 },
    { hide: "xpn", gear: [1, -2], draw: SP(10.5, 11, 0), recolor: { h: FLUSH, e: "#ff4a3a" }, vfx: [EYES(BLOOD, 1, -2), ...JAW(1, -2)], fx: [["vein", 21, -5]], glow: 1, ms: 160 },
    { hide: "xpn", dx: 1, gear: [1, -2], draw: SP(10.5, 11, 0), recolor: { h: FLUSH, e: "#ff4a3a" }, vfx: [EYES(BLOOD, 1, -2)], ms: 90 },
    { hide: "xpn", gear: [1, -2], draw: SP(9.5, 11, 0), recolor: { h: FLUSH, e: "#ff4a3a" }, vfx: [EYES(GLARE, 1, -2)], ms: 400 },
  ] },
  // Gaping: a long yawn, head back, and the skull on the shield yawns with him.
  gape: { loop: true, frames: [
    { head: [0, -1], blink: 1, ms: 300 },
    { head: [0, -2], blink: 1, vfx: [...GAPE, EYES(SOUL), ["dots", SOULD, 17, 21]], ms: 260 },
    { head: [0, -2], blink: 1, vfx: [...GAPE, EYES(SOUL), ["dots", SOUL, 17, 21, 20, 19], ["dots", SOULD, 21, 17]], ms: 300 },
    { head: [0, -1], blink: 1, vfx: [...JAW(), ["dots", SOULD, 22, 15]], ms: 260 },
    { ms: 160 }, { blink: 1, ms: 120 }, { ms: 500 },
  ] },
  // Editing: he carves a new name into the grave with his spear's point, chips of stone flying.
  edit: { loop: true, frames: [
    { hide: "xpn", head: [1, 1], draw: SP(12.5, 20, 26), vfx: [...stele(1), ...candle(0)], lamp: CANDLE_LAMP, ms: 200 },
    { hide: "xpn", head: [1, 1], draw: SP(13.5, 20, 26), vfx: [...stele(1), ...candle(1), ["dots", BONEM, 30, 26, 28, 24]], lamp: CANDLE_LAMP, ms: 140 },
    { hide: "xpn", head: [1, 1], draw: SP(12.5, 20, 26), vfx: [...stele(1.5), ...candle(0), ["dots", BONED, 27, 22]], lamp: CANDLE_LAMP, ms: 200 },
    { hide: "xpn", head: [1, 1], draw: SP(13.5, 20, 26), vfx: [...stele(1.5), ...candle(1), ["dots", BONEM, 30, 26, 27, 23]], lamp: CANDLE_LAMP, ms: 140 },
    { hide: "xpn", head: [1, 1], draw: SP(12.5, 20, 26), vfx: [...stele(2), ...candle(0), ["dots", BONED, 26, 34]], lamp: CANDLE_LAMP, ms: 200 },
    { hide: "xpn", head: [1, 1], blink: 1, draw: SP(12.5, 20, 26), vfx: [...stele(2), ...candle(1)], lamp: CANDLE_LAMP, ms: 300 },
  ] },
  // Searching: he holds the shield up and the skull's eyes cast their light, sweeping the dark.
  search: { loop: true, frames: [
    { gear: [0, -1], head: [1, -1], vfx: [EYES(SOUL, 0, -1), ["trail", 18, 19, 44, 6, SOULD], ["trail", 16, 19, 42, 4, SOULD]], ms: 500 },
    { gear: [0, -1], head: [1, 0], vfx: [EYES(SOUL, 0, -1), ["trail", 18, 19, 46, 18, SOULD], ["trail", 16, 19, 44, 17, SOULD]], ms: 500 },
    { gear: [0, -1], head: [1, 1], vfx: [EYES(SOUL, 0, -1), ["trail", 18, 19, 44, 32, SOULD], ["trail", 16, 19, 42, 33, SOULD]], ms: 500 },
    { gear: [0, -1], head: [1, 0], blink: 1, vfx: [EYES(SOUL, 0, -1), ["trail", 18, 19, 46, 18, SOULD], ["trail", 16, 19, 44, 17, SOULD]], ms: 300 },
  ] },
};
