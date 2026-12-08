// The Ash Pyromancer's own clips. His gift is fire, and every clip shapes it differently: a candle, a
// sun, a "!", a jet, a blue flame, fire he swallows. The island's mark stays, in his own colours.
const FIRE = "#fbb43a", EMB = "#ec6a1e", CRIMSON = "#a8261a", SMOKE = "#7c7b86", ASH = "#55545f";
const NOFIRE = { drop: { chars: "ROYW", cols: [19, 29], rows: [0, 11] } };
const smallFire = (rows) => ({ ...NOFIRE, draw: [["flame", 25, 10, rows]] });
const LHAND = { chars: "n", cols: [3, 7], rows: [19, 21] };
const PSCROLL = { p: "#e8dcb8", l: "#a08a60", r: "#6b4a2a", e: EMB };
// Held at his chest under the beak, the burning hand beside it: the corner nearest the fire catches.
const HOLD = { drop: { chars: "an", cols: [3, 7], rows: [14, 20] }, draw: [["arm", 6, 15, 14, 18, "rustD"], ["hand", 14, 17, "leather"]] };
const scroll = (burn) => pix(14, 11, ["rrrrr", "plplp", "ppplp", "plppp", burn ? "pplpe" : "pplpp", "rrrrr"], PSCROLL);
const fireBang = (k) => pix(24, -8, ["YOY", "OYO", "YWY", "OYO", ".Y.", "...", "OYO"].map((r) => (k ? r.replace(/Y/g, "T").replace(/O/g, "Y").replace(/T/g, "O") : r)), { Y: FIRE, O: EMB, W: "#fff1a8" });
const jets = (dy, k) => pix(6, 35 + dy, (k ? ["Y.Y...Y.Y", "OYO..OYOY", ".O....O.O", ".R....R.."] : [".Y.Y..Y.Y", "OYOY..OYO", "O.O....O.", "..R....R."]).slice(0, Math.max(1, -dy)), { Y: FIRE, O: EMB, R: CRIMSON });
const BLUE = { R: "#1a3a8a", O: "#3a6aff", Y: "#8ab4ff", W: "#ffffff", e: "#8ab4ff" };
// The burning hand lowered like a torch, and the pool of light it throws on the ground.
const torch = (hx, hy) => ({ drop: "ROYWn", draw: [["arm", 20, 14, hx, hy, "rust"], ["hand", hx, hy, "leather"], ["flame", hx + 1, hy - 1, 7]], lamp: { x: hx + 1, y: hy + 6, r: 12, c: "#ffa040" } });
const pool = (cx) => pix(cx - 4, 35, ["ooOOOOoo"], { o: "#4a2a18", O: "#7a4422" });
const breath = (k) => pix(23, 5, k ? ["...YY.Y.", "..YOWYOY", "YYOWWOOY", "..YOOYY.", "....Y..."] : ["..YY....", ".YOWY...", "YOWWOY..", ".YOOY...", "..Y....."], { Y: FIRE, O: EMB, W: "#fff1a8" });

UNIQUE["Ash Pyromancer"] = {
  // Thinking: the fire shrinks to a candle; the thoughts rise from it as rings of smoke.
  think: { loop: true, frames: [
    { ...smallFire(3), head: [0, 1], ms: 400 },
    { ...smallFire(3), head: [0, 1], vfx: [["ring", 25, 4, 1, 1, SMOKE, false]], ms: 380 },
    { ...smallFire(4), head: [0, 1], vfx: [["ring", 25, 4, 1, 1, SMOKE, false], ["ring", 26, 0, 2, 1, SMOKE, false]], ms: 380 },
    { ...smallFire(3), head: [0, 1], vfx: [["ring", 25, 4, 1, 1, SMOKE, false], ["ring", 26, 0, 2, 1, SMOKE, false], ["ring", 27, -5, 2, 2, ASH, false]], ms: 600 },
    { ...smallFire(3), head: [0, 1], blink: 1, ms: 140 },
  ] },
  // Reading: a scroll held up in the other hand, lit by the flame; its corner catches and he blows it out.
  read: { loop: true, frames: [
    { ...HOLD, head: [0, 1], vfx: scroll(false), lamp: { x: 18, y: 12, r: 14, c: "#ffa040" }, ms: 700 },
    { ...HOLD, head: [0, 2], vfx: scroll(false), lamp: { x: 18, y: 12, r: 14, c: "#ffa040" }, ms: 700 },
    { ...HOLD, head: [0, 1], vfx: [...scroll(true), ["dots", FIRE, 19, 15, 20, 14]], lamp: { x: 18, y: 12, r: 14, c: "#ffa040" }, fx: [["bang", 13, -7]], ms: 260 },
    { ...HOLD, head: [0, 1], vfx: [...scroll(false), ["puff", 20, 14, 1]], blink: 1, ms: 220 },
    { ...HOLD, head: [0, 1], vfx: scroll(false), ms: 400 },
  ] },
  // Asking: he draws a "?" in the air with his burning finger; it hangs there, flickering.
  question: { loop: true, frames: [
    { gear: [0, -1], head: [1, 0], fx: [["ask", 12, -7, EMB]], ms: 300 },
    { gear: [1, -1], head: [1, 0], fx: [["ask", 12, -7, FIRE]], ms: 300 },
    { head: [1, 0], fx: [["ask", 12, -8, EMB]], ms: 300 },
    { head: [1, 0], blink: 1, fx: [["ask", 12, -7, FIRE]], ms: 120 },
    { head: [1, 0], fx: [["ask", 12, -7, CRIMSON]], ms: 400 },
  ] },
  // Listening: the flame leans toward the sound, and the sound comes in as heat.
  listen: { loop: true, frames: [
    { gear: [1, 0], head: [1, 1], vfx: [["arc", 41, 4, 6, 140, 220, CRIMSON, 1]], ms: 240 },
    { gear: [1, 0], head: [1, 1], lean: 1, vfx: [["arc", 41, 4, 6, 140, 220, CRIMSON, 1], ["arc", 41, 4, 3, 145, 215, EMB, 1]], ms: 240 },
    { gear: [2, 0], head: [1, 1], lean: 1, vfx: [["arc", 41, 4, 3, 145, 215, EMB, 1]], recolor: { O: FIRE, Y: "#fff1a8" }, glow: 1, ms: 500 },
    { gear: [1, 0], head: [1, 0], blink: 1, ms: 120 },
  ] },
  // Speaking: every word comes out with a little tongue of fire.
  speak: { loop: true, frames: [
    { fx: [["talk", 21, -5, FIRE]], vfx: [["dots", FIRE, 22, 8, 23, 7]], ms: 160 },
    { band: 1, fx: [["talk", 21, -5, EMB]], vfx: [["dots", EMB, 24, 7]], ms: 140 },
    { fx: [["talk", 21, -5, FIRE]], vfx: [["dots", FIRE, 22, 8, 23, 7, 24, 6]], ms: 160 },
    { blink: 1, ms: 110 }, { ms: 300 },
  ] },
  // Dancing: he juggles three embers over his head, stepping side to side.
  dance: { loop: true, frames: [
    { ...NOFIRE, dx: -1, gear: [0, -1], draw: [["ball", 24, -2, 1], ["ball", 15, -7, 1], ["ball", 6, -2, 1]], ms: 180 },
    { ...NOFIRE, draw: [["ball", 21, -6, 1], ["ball", 9, -6, 1], ["ball", 24, 3, 1]], ms: 180 },
    { ...NOFIRE, dx: 1, gear: [0, -1], draw: [["ball", 15, -7, 1], ["ball", 6, -2, 1], ["ball", 24, -2, 1]], ms: 180 },
    { ...NOFIRE, draw: [["ball", 9, -6, 1], ["ball", 24, 3, 1], ["ball", 21, -6, 1]], ms: 180 },
  ] },
  // Swallowing: a fire-eater's trick. The flame goes to his beak and down; his throat glows, smoke comes out.
  swallow: { loop: false, frames: [
    { gear: [-2, -1], head: [0, -1], ms: 220 },
    { gear: [-4, -1], head: [0, -1], ms: 160 },
    { ...NOFIRE, head: [0, -1], band: 1, recolor: { B: EMB }, ms: 260 },
    { ...NOFIRE, recolor: { B: CRIMSON }, glow: 1, ms: 200 },
    { ...NOFIRE, vfx: [["puff", 23, 6, 1]], ms: 200 },
    { ...NOFIRE, vfx: [["puff", 25, 3, 2]], blink: 1, ms: 220 },
    { ...smallFire(3), vfx: [["puff", 27, 0, 1]], ms: 160 }, { ms: 400 },
  ] },
  // Preening: stray embers have caught on his robe; he pats each one out and it goes up as smoke.
  preen: { loop: false, frames: [
    { head: [-1, 1], vfx: [["dots", FIRE, 8, 23, 11, 27, 7, 30, 8, 22, 12, 26], ["dots", EMB, 9, 23, 12, 27, 8, 30, 7, 31]], fx: [["bang", 6, -6, EMB]], ms: 360 },
    { drop: LHAND, head: [-1, 1], draw: [["hand", 8, 22, "leather"]], vfx: [["puff", 9, 21, 2], ["dots", FIRE, 11, 27, 7, 30], ["dots", EMB, 12, 27, 8, 30]], ms: 200 },
    { drop: LHAND, head: [-1, 1], draw: [["hand", 11, 26, "leather"]], vfx: [["puff", 12, 25, 2], ["dots", FIRE, 7, 30], ["dots", EMB, 8, 30]], ms: 200 },
    { drop: LHAND, head: [-1, 1], draw: [["hand", 7, 29, "leather"]], vfx: [["puff", 6, 28, 2], ["puff", 11, 21, 1]], ms: 200 },
    { head: [-1, 1], vfx: [["puff", 9, 24, 1], ["dots", ASH, 4, 33, 12, 34]], blink: 1, ms: 220 },
    { vfx: [["dots", ASH, 5, 35, 11, 35]], ms: 400 },
  ] },
  // Startled: the flame roars up out of his hand; he jumps, and comes down singed and smoking.
  startle: { loop: false, frames: [
    { dy: -2, gear: [0, -2], vfx: [["burst", 25, -3, 5, EMB]], fx: [["bang", 12, -8]], glow: 1, ms: 120 },
    { gear: [0, -1], vfx: [["burst", 25, -2, 3, FIRE]], fx: [["bang", 12, -6]], glow: 1, ms: 140 },
    { vfx: [["puff", 13, -2, 2]], fx: [["bang", 12, -6]], ms: 260 },
    { vfx: [["puff", 15, -5, 1]], blink: 1, ms: 160 }, { ms: 400 },
  ] },
  // Basking: he rounds his fire into a little sun and lifts it, eyes shut, warmed by his own light.
  sun: { loop: true, frames: [
    { ...NOFIRE, head: [0, -1], lean: -1, blink: 1, draw: [["ball", 25, 4, 3]], vfx: [["ring", 25, 4, 5, 5, FIRE, true]], lamp: { x: 25, y: 4, r: 16, c: "#ffb050" }, glow: 1, ms: 700 },
    { ...NOFIRE, head: [0, -1], lean: -1, blink: 1, band: 1, draw: [["ball", 25, 4, 3]], vfx: [["ring", 25, 4, 6, 6, EMB, true]], lamp: { x: 25, y: 4, r: 18, c: "#ffb050" }, glow: 1, ms: 700 },
  ] },
  // Threatening: his fire turns blue, the hottest kind; his eyes go blue with it and he trembles.
  threat: { loop: true, frames: [
    { lean: 1, gear: [0, -1], recolor: BLUE, lamp: { x: 25, y: 4, r: 14, c: "#6a8aff" }, glow: 1, ms: 420 },
    { lean: 1, gear: [0, -1], dx: 1, recolor: BLUE, fx: [["vein", 20, -5]], lamp: { x: 25, y: 4, r: 14, c: "#6a8aff" }, glow: 1, ms: 80 },
    { lean: 1, gear: [0, -1], dx: -1, recolor: BLUE, fx: [["vein", 20, -5]], lamp: { x: 25, y: 4, r: 14, c: "#6a8aff" }, glow: 1, ms: 80 },
    { lean: 1, gear: [0, -2], recolor: BLUE, vfx: [["burst", 25, -3, 3, "#8ab4ff"]], lamp: { x: 25, y: 3, r: 16, c: "#6a8aff" }, glow: 1, ms: 300 },
  ] },
  // Gaping: a yawn that ends in a little breath of fire.
  gape: { loop: true, frames: [
    { head: [0, -1], lean: -1, blink: 1, ms: 300 },
    { head: [0, -1], lean: -1, blink: 1, draw: [["ball", 23, 6, 1]], ms: 200 },
    { ...NOFIRE, head: [0, -1], lean: -1, blink: 1, vfx: breath(0), lamp: { x: 29, y: 4, r: 12, c: "#ffa040" }, ms: 220 },
    { ...NOFIRE, head: [0, -1], lean: -1, blink: 1, vfx: breath(1), lamp: { x: 31, y: 4, r: 14, c: "#ffa040" }, ms: 220 },
    { head: [0, -1], vfx: [["puff", 31, 2, 2]], ms: 260 },
    { band: 1, ms: 200 }, { blink: 1, ms: 120 }, { ms: 500 },
  ] },
  // Flying: fire jets out under his feet and lifts him; they sputter and he drops back down.
  fly: { loop: true, frames: [
    { vfx: [["dots", FIRE, 8, 35, 15, 35]], ms: 160 },
    { dy: -2, vfx: jets(-2, 0), lamp: { x: 11, y: 34, r: 10, c: "#ffa040" }, ms: 110 },
    { dy: -4, vfx: jets(-4, 1), lamp: { x: 11, y: 32, r: 12, c: "#ffa040" }, ms: 110 },
    { dy: -6, vfx: jets(-6, 0), lamp: { x: 11, y: 31, r: 12, c: "#ffa040" }, ms: 120 },
    { dy: -6, vfx: jets(-6, 1), lamp: { x: 11, y: 31, r: 12, c: "#ffa040" }, ms: 120 },
    { dy: -5, vfx: [["puff", 8, 32, 1], ["puff", 15, 32, 1]], ms: 160 },
    { dy: -2, vfx: [["puff", 10, 34, 2]], ms: 140 },
    { band: 1, vfx: [["dots", ASH, 5, 35, 17, 35]], ms: 200 }, { ms: 500 },
  ] },
  // Editing: he welds with his flame; sparks spray and a glowing seam grows where he works.
  edit: { loop: true, frames: [
    { gear: [2, 4], head: [1, 1], vfx: [["trail", 27, 24, 28, 24, EMB]], fx: [["spark", 30, 21]], lamp: { x: 29, y: 22, r: 8, c: "#ffa040" }, ms: 140 },
    { gear: [3, 4], head: [1, 1], vfx: [["trail", 27, 24, 30, 24, EMB]], fx: [["star", 31, 20]], lamp: { x: 30, y: 22, r: 8, c: "#ffa040" }, ms: 140 },
    { gear: [4, 4], head: [1, 1], vfx: [["trail", 27, 24, 32, 24, FIRE]], fx: [["spark", 33, 21]], lamp: { x: 31, y: 22, r: 8, c: "#ffa040" }, ms: 140 },
    { gear: [4, 4], head: [1, 1], vfx: [["trail", 27, 24, 32, 24, FIRE], ["dots", "#fff1a8", 32, 24]], blink: 1, ms: 160 },
    { head: [1, 1], vfx: [["trail", 27, 24, 32, 24, CRIMSON]], ms: 260 },
  ] },
  // Approval: the fire rises out of his hand into a burning "!" and waits there for us.
  approval: { loop: true, frames: [
    { dy: -1, lean: 1, vfx: fireBang(0), lamp: { x: 25, y: -3, r: 12, c: "#ffa040" }, ms: 110 },
    { lean: 1, vfx: fireBang(1), lamp: { x: 25, y: -3, r: 12, c: "#ffa040" }, glow: 1, ms: 300 },
    { lean: 1, vfx: fireBang(0), lamp: { x: 25, y: -3, r: 13, c: "#ffb050" }, glow: 1, ms: 300 },
    { lean: 1, head: [1, 0], vfx: fireBang(1), lamp: { x: 25, y: -3, r: 12, c: "#ffa040" }, glow: 1, ms: 300 },
    { lean: 1, head: [1, 0], blink: 1, vfx: fireBang(0), ms: 120 },
  ] },
  // Searching: he lowers his burning hand like a torch and walks its light along the ground; at last an
  // ember glints back at him.
  search: { loop: true, frames: [
    { ...torch(26, 22), head: [1, 1], lean: 1, vfx: pool(27), ms: 360 },
    { ...torch(28, 24), head: [2, 1], lean: 1, vfx: pool(30), ms: 360 },
    { ...torch(26, 22), head: [1, 1], lean: 1, vfx: pool(27), ms: 260 },
    { ...torch(23, 23), head: [0, 1], vfx: pool(23), ms: 360 },
    { ...torch(23, 23), head: [0, 1], blink: 1, vfx: pool(23), ms: 120 },
    { ...torch(28, 24), head: [2, 1], lean: 1, vfx: [...pool(30), ["dots", "#fff1a8", 32, 35], ["dots", FIRE, 31, 35, 33, 35]], fx: [["star", 32, 31]], ms: 420 },
    { ...torch(28, 24), head: [2, 1], lean: 1, vfx: [...pool(30), ["dots", FIRE, 32, 35]], fx: [["bang", 18, -5, FIRE]], ms: 400 },
  ] },
  // Hello: he flicks a spark up over his head and it bursts like a small firework, sparks raining down.
  hello: { loop: false, frames: [
    { gear: [0, 1], head: [1, 0], ms: 160 },
    { gear: [0, -2], recolor: { O: FIRE, Y: "#fff1a8" }, vfx: [["dots", FIRE, 25, -1, 25, -2]], ms: 110 },
    { vfx: [["dots", FIRE, 24, -5, 24, -6], ["dots", EMB, 25, -3]], ms: 110 },
    { head: [0, -1], vfx: [["burst", 23, -6, 4, FIRE]], lamp: { x: 23, y: -5, r: 14, c: "#ffb050" }, glow: 1, ms: 160 },
    { head: [0, -1], vfx: [["burst", 23, -6, 6, EMB], ["dots", "#fff1a8", 23, -6]], lamp: { x: 23, y: -5, r: 12, c: "#ffb050" }, ms: 160 },
    { head: [0, -1], blink: 1, vfx: [["dots", FIRE, 16, -2, 30, -2, 19, 0, 27, 0], ["dots", EMB, 16, -1, 30, -1, 19, 1, 27, 1]], ms: 200 },
    { vfx: [["dots", CRIMSON, 15, 3, 31, 3, 18, 5, 28, 5]], ms: 200 },
    { vfx: [["dots", ASH, 14, 7, 32, 7]], ms: 220 }, { ms: 400 },
  ] },
};
