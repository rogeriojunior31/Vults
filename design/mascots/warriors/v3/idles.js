// Idle: they do not fly, so standing still is where each one shows who they are. A few seconds of
// breathing, then one habit of their own, then breathing again. The tile is CW wide: nothing past it.
const BREATH = [{ ms: 1500 }, { band: 1, ms: 700 }, { ms: 900 }, { blink: 1, ms: 120 }, { ms: 700 }];
const idleOf = (habit) => [...BREATH, ...habit, { band: 1, ms: 700 }, { ms: 600 }];

const IDLE = {
  // Lifts the greatsword before the helm and checks the edge: a glint runs up the blade.
  "Carrion Knight": idleOf([
    { hide: "sgqm", draw: KW(20, 14, -90), ms: 160 },
    { hide: "sgqm", draw: KW(21, 10, -90), head: [1, 0], ms: 380 },
    { hide: "sgqm", draw: KW(21, 10, -90), head: [1, 0], vfx: [["burst", 21, 6, 1, "#ffffff"]], ms: 110 },
    { hide: "sgqm", draw: KW(21, 10, -90), head: [1, 0], vfx: [["burst", 21, 2, 1, "#ffffff"]], ms: 110 },
    { hide: "sgqm", draw: KW(21, 10, -90), head: [1, 0], vfx: [["burst", 21, -2, 2, "#eef3f7"]], glow: 1, ms: 160 },
    { hide: "sgqm", draw: KW(21, 10, -90), head: [1, 0], blink: 1, ms: 120 },
    { hide: "sgqm", draw: KW(21, 10, -90), ms: 420 },
    { hide: "sgqm", draw: KW(20, 14, -90), ms: 160 },
  ]),
  // Plays with the fire: an ember hops off the flame and back, then the flame sinks to coals and roars up.
  "Ash Pyromancer": idleOf([
    { draw: [["ball", 26, -2, 1]], lamp: { x: 26, y: -2, r: 6, c: "#ffa040" }, head: [1, 0], ms: 140 },
    { draw: [["ball", 29, -4, 1]], lamp: { x: 29, y: -4, r: 6, c: "#ffa040" }, head: [1, 0], ms: 140 },
    { draw: [["ball", 31, -2, 1]], lamp: { x: 31, y: -2, r: 6, c: "#ffa040" }, head: [1, 0], ms: 140 },
    { draw: [["ball", 29, 0, 1]], lamp: { x: 29, y: 0, r: 6, c: "#ffa040" }, head: [1, 0], ms: 140 },
    { fx: [["spark", 26, 0]], head: [1, 0], ms: 260 },
    { recolor: { R: "#5a1c16", O: "#a8261a", Y: "#ec6a1e", W: "#fbb43a" }, ms: 420 },
    { recolor: { R: "#3a1612", O: "#5a1c16", Y: "#a8261a", W: "#ec6a1e" }, vfx: [["puff", 25, -2, 1]], blink: 1, ms: 360 },
    { gear: [0, -1], recolor: { R: "#ec6a1e", O: "#fbb43a", Y: "#fff1a8", W: "#ffffff" }, vfx: [["burst", 25, -1, 3, "#fbb43a"]], glow: 1, ms: 160 },
    { gear: [0, -1], recolor: { O: "#fbb43a", Y: "#fff1a8" }, fx: [["spark", 22, -3], ["dot", 28, -4]], ms: 220 },
  ]),
  // Watches a leaf ride the wind across the tile, the head following it.
  "Dusk Hunter": idleOf([
    { head: [1, 0], vfx: [["dots", "#c08a3a", 32, 4, 33, 4]], ms: 240 },
    { head: [1, 0], vfx: [["dots", "#c08a3a", 27, 2, 28, 3]], ms: 240 },
    { vfx: [["dots", "#c08a3a", 22, 0, 23, 0]], ms: 240 },
    { vfx: [["dots", "#c08a3a", 17, -2, 18, -3]], ms: 240 },
    { head: [-1, 0], vfx: [["dots", "#c08a3a", 11, -1, 12, -1]], ms: 240 },
    { head: [-1, 0], vfx: [["dots", "#c08a3a", 6, 1, 7, 2]], ms: 240 },
    { head: [-1, 0], vfx: [["dots", "#c08a3a", 1, 3, 2, 3]], ms: 240 },
    { head: [-1, 0], blink: 1, ms: 120 },
    { head: [-1, 0], ms: 420 },
  ]),
  // Prays: bows, the eyes close, the halo brightens and motes of light rise from the hands.
  "Pale Sun Cleric": idleOf([
    { head: [0, 1], ms: 260 },
    { head: [0, 1], blink: 1, ms: 300 },
    { head: [0, 1], blink: 1, recolor: { O: "#fff1a8" }, vfx: [["dots", "#fff6c8", 5, 12, 5, 13, 24, 14, 24, 15]], ms: 300 },
    { head: [0, 1], blink: 1, recolor: { O: "#fff6c8", S: "#ffffff" }, vfx: [["ring", 13, 3, 8, 6, "#fff1a8", true], ["dots", "#fff6c8", 5, 8, 5, 9, 24, 10, 24, 11, 9, 13, 9, 14]], glow: 1, ms: 320 },
    { head: [0, 1], blink: 1, recolor: { O: "#fff6c8", S: "#ffffff" }, vfx: [["ring", 13, 3, 10, 8, "#f2d98a", true], ["dots", "#f2d98a", 6, 3, 6, 4, 23, 5, 23, 6, 9, 8, 9, 9]], glow: 1, ms: 320 },
    { head: [0, 1], blink: 1, recolor: { O: "#fff1a8" }, vfx: [["dots", "#d0a64a", 7, -2, 7, -1, 22, 0, 22, 1, 10, 2, 10, 3]], ms: 320 },
    { head: [0, 1], ms: 240 },
  ]),
  // The skull on the shield stirs: its eyes light, the Sentinel looks down at it and knocks it quiet.
  "Ossuary Sentinel": idleOf([
    { recolor: { E: "#f2ecdc" }, ms: 220 },
    { recolor: { E: "#ff8a6a" }, glow: 1, ms: 240 },
    { recolor: { E: "#ff8a6a" }, head: [1, 1], glow: 1, ms: 360 },
    { recolor: { E: "#f2ecdc" }, head: [1, 1], ms: 160 },
    { recolor: { E: "#ff8a6a" }, head: [1, 1], glow: 1, ms: 200 },
    { head: [1, 1], gear: [-1, 0], ms: 120 },
    { head: [1, 1], fx: [["spark", 26, 18]], ms: 120 },
    { head: [1, 1], recolor: { E: "#6b6250" }, ms: 380 },
    { head: [1, 1], blink: 1, ms: 120 },
  ]),
};

// Sleep: each one dozes the way they would. Nothing past the CW tile.
const Z = (tx, ty) => [["zs", tx + 6, ty + 4]], ZZ = (tx, ty) => [["zs", tx + 6, ty + 4], ["z", tx + 9, ty - 1]];
// The raised hand and its fire taken away, the arm drawn down along the robe.
const PYRO_DOWN = { drop: { chars: "ROYWno", cols: [20, 29], rows: [0, 12] }, lamp: null, draw: [["arm", 19, 13, 22, 19, "rust"], ["hand", 21, 19, "leather"]] };
const SLEEP = {
  // Dozes on his feet over the planted sword, nods too far, jerks awake, and nods off again.
  "Carrion Knight": [
    { head: [0, 1], band: 1, blink: 1, fx: Z(14, -7), ms: 1400 },
    { head: [0, 1], blink: 1, fx: ZZ(14, -7), ms: 1400 },
    { head: [0, 1], band: 1, blink: 1, fx: Z(14, -7), ms: 1200 },
    { head: [0, 2], lean: 1, blink: 1, ms: 700 },
    { head: [0, -1], ms: 120 },
    { fx: [["bang", 15, -7]], glow: 1, ms: 420 },
    { blink: 1, ms: 160 }, { ms: 500 }, { head: [0, 1], blink: 1, ms: 600 },
  ],
  // Lowers the hand and lets the fire die: only a coal on the fingers, glowing with each breath, and smoke.
  "Ash Pyromancer": [
    { ...PYRO_DOWN, head: [0, 1], band: 1, blink: 1, fx: Z(12, -7), vfx: [["dots", "#a8261a", 22, 19], ["puff", 23, 15, 1]], ms: 1300 },
    { ...PYRO_DOWN, head: [0, 1], blink: 1, fx: ZZ(12, -7), vfx: [["dots", "#ec6a1e", 22, 19], ["puff", 24, 12, 1]], ms: 1300 },
    { ...PYRO_DOWN, head: [0, 1], band: 1, blink: 1, fx: Z(12, -7), vfx: [["dots", "#a8261a", 22, 19], ["puff", 25, 9, 1]], ms: 1300 },
    { ...PYRO_DOWN, head: [0, 1], blink: 1, fx: ZZ(12, -7), vfx: [["dots", "#5a1c16", 22, 19]], ms: 1300 },
  ],
  // Pulls the hat down over the eyes; the leaf from his idle settles on the brim.
  "Dusk Hunter": [
    { lift: { chars: "Hbq", rows: [0, 6], dy: 1 }, head: [0, 1], band: 1, blink: 1, fx: Z(12, -6), ms: 1500 },
    { lift: { chars: "Hbq", rows: [0, 6], dy: 1 }, head: [0, 1], blink: 1, fx: ZZ(12, -6), vfx: [["dots", "#c08a3a", 6, -1, 7, 0]], ms: 900 },
    { lift: { chars: "Hbq", rows: [0, 6], dy: 1 }, head: [0, 1], band: 1, blink: 1, fx: Z(12, -6), vfx: [["dots", "#c08a3a", 6, 1, 7, 1]], ms: 1500 },
    { lift: { chars: "Hbq", rows: [0, 6], dy: 1 }, head: [0, 1], blink: 1, fx: ZZ(12, -6), vfx: [["dots", "#c08a3a", 6, 1, 7, 1]], ms: 1500 },
  ],
  // The halo dims to a low ember and swells with each breath; a mote drifts down like a falling star.
  "Pale Sun Cleric": [
    { head: [0, 1], band: 1, blink: 1, recolor: { O: "#6b5a3a" }, fx: Z(12, -7), ms: 1400 },
    { head: [0, 1], blink: 1, recolor: { O: "#a08850" }, fx: ZZ(12, -7), vfx: [["dots", "#fff6c8", 6, -2]], ms: 700 },
    { head: [0, 1], blink: 1, recolor: { O: "#a08850" }, fx: ZZ(12, -7), vfx: [["dots", "#f2d98a", 5, 3]], ms: 700 },
    { head: [0, 1], band: 1, blink: 1, recolor: { O: "#6b5a3a" }, fx: Z(12, -7), vfx: [["dots", "#d0a64a", 5, 8]], ms: 1400 },
  ],
  // The Sentinel sleeps behind the shield, but the skull keeps watch: its glow comes and goes.
  "Ossuary Sentinel": [
    { head: [0, 1], band: 1, blink: 1, fx: Z(13, -6), ms: 1400 },
    { head: [0, 1], blink: 1, fx: ZZ(13, -6), recolor: { E: "#a8463a" }, ms: 500 },
    { head: [0, 1], blink: 1, fx: ZZ(13, -6), recolor: { E: "#ff8a6a" }, glow: 1, ms: 900 },
    { head: [0, 1], band: 1, blink: 1, fx: Z(13, -6), recolor: { E: "#a8463a" }, ms: 500 },
    { head: [0, 1], band: 1, blink: 1, fx: Z(13, -6), ms: 1200 },
  ],
};

// Approval: each one turns to us and waits for our answer in their own way, the "!" always above.
const B = (tx, ty) => ["bang", tx + 1, ty];
const APPROVAL = {
  // Leans in, eyes lit, and taps the sword's point on the ground: an impatient knock, knock.
  "Carrion Knight": [
    { dy: -1, lean: 1, fx: [B(14, -7)], glow: 1, ms: 110 },
    { lean: 1, fx: [B(14, -7)], glow: 1, ms: 700 },
    { lean: 1, gear: [0, -1], fx: [B(14, -7)], glow: 1, ms: 140 },
    { lean: 1, fx: [B(14, -7), ["spark", 13, 33]], glow: 1, ms: 160 },
    { lean: 1, gear: [0, -1], fx: [B(14, -7)], glow: 1, ms: 140 },
    { lean: 1, fx: [B(14, -7), ["spark", 13, 33]], glow: 1, ms: 160 },
    { lean: 1, fx: [B(14, -7)], glow: 1, ms: 600 },
    { lean: 1, blink: 1, fx: [B(14, -7)], ms: 120 },
  ],
  // Holds the flame out to us like a lantern, waiting: it pulses brighter, waiting for a word.
  "Ash Pyromancer": [
    { dy: -1, gear: [0, -1], fx: [B(12, -7)], ms: 110 },
    { gear: [0, -1], lean: 1, recolor: { O: "#fbb43a", Y: "#fff1a8" }, fx: [B(12, -7)], lamp: { x: 25, y: 0, r: 10, c: "#ffa040" }, ms: 500 },
    { gear: [0, -1], lean: 1, fx: [B(12, -7)], ms: 400 },
    { gear: [0, -1], lean: 1, recolor: { R: "#ec6a1e", O: "#fbb43a", Y: "#fff1a8", W: "#ffffff" }, fx: [B(12, -7), ["dot", 26, -4]], lamp: { x: 25, y: 0, r: 12, c: "#ffb050" }, ms: 500 },
    { gear: [0, -1], lean: 1, fx: [B(12, -7)], ms: 400 },
    { gear: [0, -1], lean: 1, blink: 1, fx: [B(12, -7)], ms: 120 },
  ],
  // Pushes the hat up to look at us, lowers the crossbow, and waits with the head tilted.
  "Dusk Hunter": [
    { dy: -1, lift: { chars: "Hbq", rows: [0, 6], dy: -1 }, fx: [B(12, -8)], ms: 110 },
    { lift: { chars: "Hbq", rows: [0, 6], dy: -1 }, gear: [0, 1], fx: [B(12, -8)], glow: 1, ms: 700 },
    { lift: { chars: "Hbq", rows: [0, 6], dy: -1 }, gear: [0, 1], head: [1, 0], fx: [B(12, -8)], glow: 1, ms: 800 },
    { lift: { chars: "Hbq", rows: [0, 6], dy: -1 }, gear: [0, 1], head: [1, 0], blink: 1, fx: [B(12, -8)], ms: 120 },
    { lift: { chars: "Hbq", rows: [0, 6], dy: -1 }, gear: [0, 1], fx: [B(12, -8)], glow: 1, ms: 600 },
  ],
  // Tilts the head like a question; the halo beats like a heart while it waits.
  "Pale Sun Cleric": [
    { dy: -1, fx: [B(12, -7)], ms: 110 },
    { head: [1, 0], recolor: { O: "#fff1a8" }, fx: [B(12, -7)], glow: 1, ms: 260 },
    { head: [1, 0], fx: [B(12, -7)], ms: 200 },
    { head: [1, 0], recolor: { O: "#fff6c8", S: "#ffffff" }, vfx: [["ring", 13, 3, 8, 6, "#fff1a8", true]], fx: [B(12, -7)], glow: 1, ms: 260 },
    { head: [1, 0], fx: [B(12, -7)], ms: 700 },
    { head: [1, 0], blink: 1, fx: [B(12, -7)], ms: 120 },
  ],
  // Knocks on the shield toward us, twice, and the skull's eyes look out with the Sentinel's.
  "Ossuary Sentinel": [
    { dy: -1, fx: [B(13, -6)], ms: 110 },
    { gear: [1, 0], recolor: { E: "#ff8a6a" }, fx: [B(13, -6), ["spark", 26, 18]], glow: 1, ms: 150 },
    { fx: [B(13, -6)], recolor: { E: "#ff8a6a" }, glow: 1, ms: 160 },
    { gear: [1, 0], recolor: { E: "#ff8a6a" }, fx: [B(13, -6), ["spark", 26, 18]], glow: 1, ms: 150 },
    { fx: [B(13, -6)], recolor: { E: "#a8463a" }, glow: 1, ms: 800 },
    { blink: 1, fx: [B(13, -6)], ms: 120 },
    { fx: [B(13, -6)], glow: 1, ms: 500 },
  ],
};

// Search: each one hunts for something the way they would.
const L = (x, y, r) => ({ x, y, r, c: "#ffa040" });
const SEARCH = {
  // A gauntlet over the visor against the glare, scanning far left, then far right.
  "Carrion Knight": [
    { draw: [["arm", 19, 15, 23, 3, "iron"], ["hand", 23, 3, "iron"]], ms: 160 },
    { head: [-1, 0], draw: [["arm", 19, 15, 22, 3, "iron"], ["hand", 22, 3, "iron"]], ms: 700 },
    { head: [-1, 0], blink: 1, draw: [["arm", 19, 15, 22, 3, "iron"], ["hand", 22, 3, "iron"]], ms: 120 },
    { draw: [["arm", 19, 15, 23, 3, "iron"], ["hand", 23, 3, "iron"]], ms: 220 },
    { head: [1, 0], lean: 1, draw: [["arm", 19, 15, 24, 3, "iron"], ["hand", 24, 3, "iron"]], ms: 800 },
    { head: [1, 0], lean: 1, draw: [["arm", 19, 15, 24, 3, "iron"], ["hand", 24, 3, "iron"]], glow: 1, ms: 300 },
    { ms: 300 },
  ],
  // Holds the flame high as a light and sweeps the dark with it, the glow sliding over the ground.
  "Ash Pyromancer": [
    { gear: [0, -1], recolor: { O: "#fbb43a", Y: "#fff1a8" }, lamp: L(24, 0, 12), ms: 200 },
    { gear: [1, -2], head: [1, 0], recolor: { O: "#fbb43a", Y: "#fff1a8" }, lamp: L(27, 4, 14), ms: 600 },
    { gear: [1, -2], head: [1, 0], recolor: { O: "#fbb43a", Y: "#fff1a8" }, fx: [["dot", 29, -4]], lamp: L(27, 4, 14), ms: 400 },
    { gear: [0, -1], recolor: { O: "#fbb43a", Y: "#fff1a8" }, lamp: L(22, 2, 12), ms: 220 },
    { gear: [-1, -2], head: [-1, 0], recolor: { O: "#fbb43a", Y: "#fff1a8" }, lamp: L(18, 4, 14), ms: 700 },
    { gear: [-1, -2], head: [-1, 0], blink: 1, recolor: { O: "#fbb43a", Y: "#fff1a8" }, lamp: L(18, 4, 14), ms: 120 },
    { gear: [0, -1], lamp: L(24, 0, 12), ms: 300 },
  ],
  // Crouches and reads the ground: tracks show up one by one ahead of him, and he follows them.
  "Dusk Hunter": [
    { bob: { above: 26, by: -1 }, head: [0, 1], ms: 300 },
    { bob: { above: 26, by: -1 }, head: [1, 1], vfx: [["dots", "#8a7050", 22, 35, 23, 35]], ms: 360 },
    { bob: { above: 26, by: -1 }, head: [1, 1], vfx: [["dots", "#8a7050", 22, 35, 23, 35, 26, 34, 27, 34]], ms: 360 },
    { bob: { above: 26, by: -1 }, head: [1, 1], vfx: [["dots", "#8a7050", 22, 35, 23, 35, 26, 34, 27, 34, 30, 35, 31, 35]], ms: 420 },
    { bob: { above: 26, by: -1 }, head: [1, 1], blink: 1, vfx: [["dots", "#8a7050", 22, 35, 23, 35, 26, 34, 27, 34, 30, 35, 31, 35]], ms: 120 },
    { head: [1, 0], gear: [0, -1], vfx: [["dots", "#8a7050", 26, 34, 27, 34, 30, 35, 31, 35]], glow: 1, ms: 600 },
    { ms: 300 },
  ],
  // The halo sends out rings of light like a lantern's sweep, and the Cleric turns to where they go.
  "Pale Sun Cleric": [
    { recolor: { O: "#fff1a8" }, vfx: [["ring", 13, 3, 6, 4, "#fff1a8", true]], ms: 200 },
    { head: [1, 0], vfx: [["ring", 13, 3, 10, 7, "#f2d98a", true]], ms: 200 },
    { head: [1, 0], vfx: [["ring", 13, 3, 14, 10, "#d0a64a", true]], ms: 220 },
    { head: [1, 0], ms: 500 },
    { head: [-1, 0], recolor: { O: "#fff1a8" }, vfx: [["ring", 13, 3, 6, 4, "#fff1a8", true]], ms: 200 },
    { head: [-1, 0], vfx: [["ring", 13, 3, 10, 7, "#f2d98a", true]], ms: 200 },
    { head: [-1, 0], vfx: [["ring", 13, 3, 14, 10, "#d0a64a", true]], ms: 220 },
    { head: [-1, 0], blink: 1, ms: 120 },
    { ms: 400 },
  ],
  // Peeks over the tower shield, left and right, while the skull's eyes search the other way.
  "Ossuary Sentinel": [
    { head: [0, -1], ms: 220 },
    { head: [1, -1], recolor: { E: "#a8463a" }, ms: 700 },
    { head: [1, -1], recolor: { E: "#ff8a6a" }, glow: 1, ms: 260 },
    { head: [0, -1], ms: 200 },
    { head: [-1, -1], recolor: { E: "#ff8a6a" }, ms: 700 },
    { head: [-1, -1], blink: 1, recolor: { E: "#a8463a" }, ms: 120 },
    { ms: 400 },
  ],
};

// Fail: what went wrong happens in their own hands, they lose it (shaking, the red mark), and they
// end on the ground. The clip loops, so the fall is quick and the time down is long.
const SHAKE = (f, n, ms) => Array.from({ length: n }, (_, i) => ({ ...f, dx: i % 2 ? 1 : -1, ms }));
const DOWN = (tx, ty, f) => [
  { ...f, fx: [["drop", tx + 7, ty + 9]], ms: 1300 },
  { ...f, blink: 1, fx: [["drop", tx + 7, ty + 10]], ms: 140 },
  { ...f, ms: 1000 },
  ...SHAKE({ ...f, fx: [["vein", tx + 8, ty + 4]] }, 4, 70),
  { ...f, ms: 900 },
];
const CRACK = ["dots", "#a39a80", 15, 10, 15, 11, 14, 12, 14, 13, 15, 14, 16, 15, 16, 16, 15, 18, 15, 19, 16, 20, 17, 21, 17, 22];
const SWORD_DOWN = ["weapon", 14, 34, 0];
const FAIL = {
  // The greatsword slips, clangs flat on the ground; he drops to his knees and pounds the dirt.
  "Carrion Knight": [
    { hide: "sgqm", draw: [["weapon", 15, 19, 90]], fx: [["bang", 15, -7]], ms: 200 },
    { hide: "sgqm", draw: [["weapon", 16, 22, 45]], lean: 1, ms: 100 },
    { hide: "sgqm", draw: [SWORD_DOWN], vfx: [["burst", 21, 34, 3, "#bcc6d2"]], lean: 1, ms: 110 },
    ...SHAKE({ hide: "sgqm", draw: [SWORD_DOWN], fx: [["vein", 22, -3]], glow: 1 }, 4, 70),
    { hide: "sgqm", draw: [SWORD_DOWN], sink: { by: 2 }, ms: 90 },
    { hide: "sgqm", draw: [SWORD_DOWN], sink: { by: 4 }, vfx: [["puff", 8, 34, 1], ["puff", 22, 34, 1]], ms: 160 },
    { hide: "sgqm", sink: { by: 4 }, draw: [SWORD_DOWN, ["arm", 19, 19, 24, 31, "iron"], ["hand", 24, 31, "iron"]], ms: 120 },
    { hide: "sgqm", sink: { by: 4 }, draw: [SWORD_DOWN, ["arm", 19, 19, 24, 33, "iron"], ["hand", 24, 33, "iron"]], vfx: [["burst", 25, 35, 2, "#d4ccb2"]], dy: 1, ms: 120 },
    { hide: "sgqm", sink: { by: 4 }, draw: [SWORD_DOWN, ["arm", 19, 19, 24, 31, "iron"], ["hand", 24, 31, "iron"]], ms: 120 },
    { hide: "sgqm", sink: { by: 4 }, draw: [SWORD_DOWN, ["arm", 19, 19, 24, 33, "iron"], ["hand", 24, 33, "iron"]], vfx: [["burst", 25, 35, 2, "#d4ccb2"]], dy: 1, ms: 160 },
    ...DOWN(14, -7, { hide: "sgqm", draw: [SWORD_DOWN], sink: { by: 4 } }),
  ],
  // The spell blows up in his face: a puff of smoke, he staggers back coughing and lands on the ground.
  "Ash Pyromancer": [
    { recolor: { O: "#fbb43a", Y: "#fff1a8" }, gear: [0, -1], ms: 140 },
    { recolor: { R: "#5a1c16", O: "#ec6a1e", Y: "#fbb43a" }, ms: 90 },
    { recolor: { R: "#ec6a1e", O: "#fbb43a", Y: "#fff1a8", W: "#ffffff" }, gear: [0, -1], vfx: [["burst", 25, 1, 4, "#ec6a1e"]], ms: 90 },
    { drop: "ROYW", vfx: [["puff", 23, 0, 4]], dx: -1, ms: 140 },
    { drop: "ROYW", vfx: [["puff", 20, -3, 4]], dx: -2, head: [-1, 0], blink: 1, ms: 160 },
    { drop: "ROYW", vfx: [["puff", 18, -6, 3]], dx: -2, sink: { by: 3 }, ms: 110 },
    { drop: "ROYW", vfx: [["puff", 17, -8, 2], ["puff", 6, 34, 1], ["puff", 18, 34, 1]], dx: -2, sink: { by: 6 }, ms: 200 },
    ...SHAKE({ drop: "ROYW", dx: -2, sink: { by: 6 }, fx: [["dot", 16, 0], ["dot", 19, -2]], blink: 1 }, 4, 80),
    ...DOWN(10, -1, { drop: "ROYW", dx: -2, sink: { by: 6 }, vfx: [["puff", 15, -1, 1]] }),
  ],
  // The bolt drops out of the crossbow; he stamps twice in a rage, throws up his arms and sits down hard.
  "Dusk Hunter": [
    { gear: [0, -1], drop: "T", draw: [["bolt", 23, 20]], fx: [["spark", 22, 15]], ms: 110 },
    { drop: "T", draw: [["bolt", 23, 28]], ms: 90 },
    { drop: "T", draw: [["bolt", 24, 34]], vfx: [["puff", 26, 34, 1]], ms: 160 },
    { drop: "T", draw: [["bolt", 24, 34]], dy: -2, fx: [["vein", 20, -3]], glow: 1, ms: 110 },
    { drop: "T", draw: [["bolt", 24, 34]], vfx: [["puff", 8, 34, 1], ["puff", 18, 34, 1]], fx: [["vein", 20, -3]], glow: 1, ms: 120 },
    { drop: "T", draw: [["bolt", 24, 34]], dy: -2, fx: [["vein", 20, -3]], glow: 1, ms: 110 },
    { drop: "T", draw: [["bolt", 24, 34]], vfx: [["puff", 8, 34, 1], ["puff", 18, 34, 1]], fx: [["vein", 20, -3]], glow: 1, ms: 160 },
    { drop: "T", draw: [["bolt", 24, 34]], sink: { by: 3 }, ms: 90 },
    { drop: "T", draw: [["bolt", 24, 34]], sink: { by: 6 }, vfx: [["puff", 6, 34, 1], ["puff", 18, 34, 1]], ms: 180 },
    ...DOWN(12, -1, { drop: "T", draw: [["bolt", 24, 34]], sink: { by: 6 }, lift: { chars: "Hbq", rows: [0, 6], dy: 1 } }),
  ],
  // The halo flickers and dies; he falls to his knees, trembling, and tries to pray it back. It stays dark.
  "Pale Sun Cleric": [
    { recolor: { O: "#fff1a8" }, ms: 160 },
    { recolor: { O: "#4a4038" }, ms: 80 },
    { recolor: { O: "#fff1a8" }, ms: 60 },
    { recolor: { O: "#4a4038" }, ms: 120 },
    { recolor: { O: "#a08850" }, ms: 50 },
    { recolor: { O: "#4a4038", S: "#8a7a5a" }, vfx: [["puff", 13, -2, 1]], fx: [["bang", 13, -9]], ms: 260 },
    { recolor: { O: "#4a4038", S: "#8a7a5a" }, sink: { by: 2, keep: "mx", carry: 2 }, ms: 90 },
    { recolor: { O: "#4a4038", S: "#8a7a5a" }, sink: { by: 4, keep: "mx", carry: 4 }, vfx: [["puff", 6, 34, 1], ["puff", 20, 34, 1]], ms: 180 },
    ...SHAKE({ recolor: { O: "#6b5a3a", S: "#8a7a5a" }, sink: { by: 4, keep: "mx", carry: 4 }, blink: 1 }, 6, 80),
    { recolor: { O: "#4a4038", S: "#8a7a5a" }, sink: { by: 4, keep: "mx", carry: 4 }, blink: 1, ms: 400 },
    ...DOWN(12, -3, { recolor: { O: "#4a4038", S: "#8a7a5a" }, sink: { by: 4, keep: "mx", carry: 4 } }),
  ],
  // A blow cracks the tower shield across the skull: he reels back and drops to one knee behind it.
  "Ossuary Sentinel": [
    { gear: [-1, 0], vfx: [["burst", 18, 13, 3, "#d4ccb2"]], ms: 90 },
    { dx: -1, vfx: [CRACK.slice(0, 12)], recolor: { E: "#ff8a6a" }, ms: 90 },
    { dx: -2, vfx: [CRACK, ["dots", "#d4ccb2", 20, 22]], recolor: { E: "#a8463a" }, ms: 120 },
    { dx: -1, vfx: [CRACK, ["dots", "#d4ccb2", 20, 29]], recolor: { E: "#6b6250" }, sink: { by: 2, keep: "xp" }, ms: 100 },
    { vfx: [CRACK, ["dots", "#d4ccb2", 21, 35, 22, 35], ["puff", 8, 34, 1]], recolor: { E: "#6b6250" }, sink: { by: 4, keep: "xp" }, ms: 200 },
    ...SHAKE({ vfx: [CRACK, ["dots", "#d4ccb2", 21, 35, 22, 35]], recolor: { E: "#6b6250" }, sink: { by: 4, keep: "xp" }, fx: [["vein", 21, -2]] }, 4, 70),
    ...DOWN(13, -2, { vfx: [CRACK, ["dots", "#d4ccb2", 21, 35, 22, 35]], recolor: { E: "#6b6250" }, sink: { by: 4, keep: "xp" } }),
  ],
};

// Hello: each one greets us in their own manner.
const HAT = (dy) => ({ chars: "Hbq", rows: [0, 6], dy });
const HELLO = {
  // A knight's salute: the greatsword raised before the helm, a bow, the blade lowered again.
  "Carrion Knight": [
    { hide: "sgqm", draw: KW(20, 14, -90), ms: 160 },
    { hide: "sgqm", draw: KW(21, 10, -90), glow: 1, vfx: [["burst", 21, -2, 2, "#eef3f7"]], ms: 420 },
    { hide: "sgqm", draw: KW(21, 10, -90), head: [0, 1], lean: 1, ms: 520 },
    { hide: "sgqm", draw: KW(21, 10, -90), head: [0, 1], lean: 1, blink: 1, ms: 120 },
    { hide: "sgqm", draw: KW(20, 14, -90), ms: 160 },
    { glow: 1, recolor: { y: "#ffffff" }, vfx: [["burst", 15, 17, 1, "#eef3f7"]], ms: 220 },
    { glow: 1, ms: 380 },
  ],
  // Waves the burning hand: the flame swings side to side and leaves sparks.
  "Ash Pyromancer": [
    { gear: [1, -1], recolor: { O: "#fbb43a", Y: "#fff1a8" }, fx: [["spark", 28, -2]], ms: 160 },
    { gear: [-1, -1], recolor: { O: "#fbb43a", Y: "#fff1a8" }, fx: [["spark", 21, -2]], ms: 160 },
    { gear: [1, -1], recolor: { O: "#fbb43a", Y: "#fff1a8" }, fx: [["spark", 28, -3]], ms: 160 },
    { gear: [-1, -1], recolor: { O: "#fbb43a", Y: "#fff1a8" }, fx: [["spark", 21, -3]], ms: 160 },
    { gear: [0, -1], recolor: { R: "#ec6a1e", O: "#fbb43a", Y: "#fff1a8", W: "#ffffff" }, vfx: [["burst", 25, -3, 3, "#fbb43a"]], glow: 1, ms: 200 },
    { blink: 1, vfx: [["ring", 25, -5, 2, 1, "#7c7b86", false]], ms: 200 },
    { vfx: [["ring", 26, -8, 3, 2, "#55545f", true]], ms: 260 },
    { vfx: [["ring", 27, -11, 4, 2, "#3a3a44", true]], ms: 260 },
  ],
  // Tips the hat: lifts it off the head with a nod and sets it back.
  "Dusk Hunter": [
    { lift: HAT(-1), ms: 120 },
    { lift: HAT(-3), head: [1, 0], ms: 160 },
    { lift: HAT(-3), head: [1, 1], ms: 360 },
    { lift: HAT(-3), head: [1, 1], blink: 1, ms: 120 },
    { lift: HAT(-1), ms: 120 },
    { vfx: [["burst", 26, 17, 2, "#dfe6ee"]], ms: 160 },
    { head: [1, 0], blink: 1, ms: 140 }, { head: [1, 0], ms: 400 },
  ],
  // A blessing: the mace lifted, the halo shines, a star of light, and a small bow.
  "Pale Sun Cleric": [
    { gear: [0, -1], ms: 140 },
    { gear: [0, -2], recolor: { O: "#fff1a8", S: "#ffffff" }, fx: [["star", 23, 0]], glow: 1, ms: 300 },
    { gear: [0, -2], recolor: { O: "#fff6c8", S: "#ffffff" }, vfx: [["ring", 13, 3, 8, 6, "#fff1a8", true]], glow: 1, ms: 260 },
    { head: [0, 1], recolor: { O: "#fff1a8" }, ms: 420 },
    { head: [0, 1], blink: 1, ms: 120 },
    { vfx: [["dots", "#fff6c8", 3, -2, 3, -1, 25, -2, 25, -1, 13, -6]], ms: 200 },
    { vfx: [["dots", "#f2d98a", 3, 3, 3, 4, 25, 3, 25, 4, 13, -4]], ms: 200 },
    { vfx: [["dots", "#d0a64a", 3, 8, 3, 9, 25, 8, 25, 9]], ms: 240 },
  ],
  // Raises the spear high, and the skull on the shield winks.
  "Ossuary Sentinel": [
    { hide: "xpn", draw: SP(6.5, 14, -90), ms: 140 },
    { hide: "xpn", gear: [0, -1], draw: SP(6.5, 10, -90), vfx: [["burst", 6, -5, 2, "#eef3f7"]], ms: 380 },
    { hide: "xpn", gear: [0, -1], draw: SP(6.5, 10, -90), recolor: { E: "#2a2228" }, ms: 160 },
    { hide: "xpn", gear: [0, -1], draw: SP(6.5, 10, -90), recolor: { E: "#fff1a8" }, glow: 1, ms: 300 },
    { hide: "xpn", draw: SP(6.5, 14, -90), ms: 140 },
    { fx: [["spark", 6, -4]], recolor: { E: "#fff1a8" }, glow: 1, ms: 200 },
    { recolor: { E: "#f2ecdc" }, ms: 400 },
  ],
};
