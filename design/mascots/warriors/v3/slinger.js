// Era IV. The Dustwind Gunslinger's own clips: a drifter of the open range. He lives in the wind and
// the dust, the straw in his beak, the hat that keeps blowing off and the revolver he is quickest with.
{
  const NAME = "Dustwind Gunslinger";
  const { BRASS, FLASH, WHITE, SMOKE, SMOKE2, RED, INK, P, flash, shot, shell, smoke, hand, bang } = GK;
  const DUST = "#c8a46a", DUSTD = "#8a6a3e", STRAW = "#e8d27a", SUN = "#ffe08a", HORSE = "#7e4e26", HORSED = "#5a3418", POSTER = "#e2cc96";

  const HAT = (dy, dx = 0) => ({ moves: [{ chars: "hH", rows: [0, 4], cols: [4, 24], dx, dy }] });
  const NOHAT = { drop: { chars: "hH", rows: [0, 4], cols: [4, 24] } };
  const LH = (x, y) => hand(7, 13, x, y, "rope", "leather");
  // The straw in his beak.
  const straw = (dy = 0) => ["dots", STRAW, 22, 8 + dy, 23, 8 + dy, 24, 7 + dy];
  const dust = (...xy) => ["dots", DUST, ...xy];
  const wind = (y, x0 = 0) => ["dots", "#8a8a96", x0, y, x0 + 1, y, x0 + 2, y, x0 + 6, y + 1, x0 + 7, y + 1];

  // Attack: the quick draw. He fans the hammer: three shots in a breath, three flashes, then he blows
  // the smoke off the barrel.
  ACTIONS[NAME] = [
    { gear: [0, -1], head: [1, 0], ms: 200 },
    P(LH(20, 17), { gear: [-1, -1], vfx: [...flash(28, 18), shot(31, 18, 46), shell(22, 15)], ms: 70 }),
    P(LH(22, 16), { gear: [0, -1], vfx: [shot(36, 18, 58)], ms: 60 }),
    P(LH(20, 17), { gear: [-1, -1], vfx: [...flash(28, 18), shot(31, 18, 48), shell(21, 13)], ms: 70 }),
    P(LH(22, 16), { gear: [0, -1], vfx: [shot(38, 18, 60), ["dots", WHITE, 59, 17, 61, 19]], ms: 60 }),
    P(LH(20, 17), { gear: [-1, -1], vfx: [...flash(28, 18), shot(31, 18, 50), shell(20, 14), ["dots", FLASH, 57, 16, 61, 20]], ms: 70 }),
    { gear: [0, -1], vfx: [smoke(29, 18, 2), shot(40, 18, 62, BRASS)], ms: 120 },
    { gear: [0, -3], head: [1, 1], vfx: [["dots", SMOKE, 28, 15, 29, 14], ["dots", BRASS, 20, 35, 22, 35, 24, 35]], ms: 260 },
    { gear: [0, -3], head: [1, 1], vfx: [["dots", SMOKE2, 29, 12, 30, 10], ["dots", BRASS, 20, 35, 22, 35, 24, 35]], ms: 260 },
    { ms: 300 },
  ];

  RUN[NAME] = { back: { rows: [23, 35], cols: [6, 11] }, front: { rows: [23, 35], cols: [12, 18] }, top: 20, dust: [8, 17] };

  // Done: he spins the revolver round his finger, drops it in the holster and touches the brim.
  const spin = (a) => ({ hide: "mM", vfx: [["arc", 21, 19, 4, a, a + 150, "#b8c0d0", 2], ["dots", BRASS, 21, 19]] });
  DONE[NAME] = [
    { ...spin(-90), ms: 80 }, { ...spin(60), ms: 80 }, { ...spin(210), ms: 80 }, { ...spin(-90), ms: 90 },
    { gear: [0, 1], ms: 160 },
    P(LH(13, 4), { ...HAT(-1), ms: 220 }),
    P(LH(13, 4), { blink: 1, ms: 160 }), { ms: 400 },
  ];

  // Sleep: hat down over his face, the straw still in his beak, a tumbleweed rolling past.
  const weed = (x) => pix(x, 31, [".ddd.", "d.d.d", "ddddd", ".ddd."], { d: DUSTD });
  SLEEP[NAME] = [
    { ...HAT(3), band: 1, blink: 1, vfx: [straw(1), ...weed(-2)], fx: [["zs", 22, -2, DUST]], ms: 1400 },
    { ...HAT(3), band: 1, blink: 1, vfx: [straw(1), ...weed(12)], fx: [["zs", 22, -2, DUST], ["z", 25, -7, DUSTD]], ms: 1400 },
    { ...HAT(3), blink: 1, vfx: [straw(1), ...weed(26)], ms: 700 },
  ];

  // Approval: his hand drops over the gun and he squints at you; the "!" is a glint of brass.
  APPROVAL[NAME] = [
    P(LH(18, 19), { head: [1, 0], ms: 140 }),
    P(LH(18, 19), { head: [1, 0], blink: 1, vfx: [bang(14, -7, BRASS)], ms: 300 }),
    P(LH(18, 19), { head: [1, 0], vfx: [bang(14, -7, FLASH)], fx: [["star", 18, -6, WHITE]], ms: 300 }),
    P(LH(18, 19), { head: [1, 0], vfx: [bang(14, -7, BRASS)], ms: 300 }),
  ];

  // Search: he shades his eyes under the brim and scans the horizon through the heat.
  SEARCH[NAME] = [
    P(LH(17, 4), { head: [0, 0], vfx: [wind(30, 24)], ms: 300 }),
    P(LH(18, 4), { head: [1, 0], vfx: [wind(28, 26)], ms: 300 }),
    P(LH(18, 4), { head: [2, 0], ms: 300 }),
    P(LH(18, 4), { head: [2, 0], blink: 1, ms: 120 }),
    P(LH(18, 4), { head: [2, -1], vfx: [dust(32, 12, 33, 11)], fx: [["bang", 12, -7, FLASH]], ms: 380 }),
    { ms: 260 },
  ];

  // Fail: a gust takes his hat clean off and rolls it away down the street; he watches it go.
  FAIL[NAME] = [
    { ...HAT(-2, -1), vfx: [wind(2, 24), wind(6, 22)], ms: 120 },
    { ...HAT(-4, -6), vfx: [wind(3, 18)], ms: 120 },
    { ...HAT(10, -12), head: [-1, 0], ms: 140 },
    { ...HAT(28, -14), head: [-1, 1], ms: 160 },
    { ...NOHAT, head: [-1, 1], band: 1, vfx: [dust(1, 34, 3, 33)], ms: 800 },
    { ...NOHAT, head: [-1, 1], band: 1, blink: 1, ms: 600 },
  ];

  // Hello: the barrel lifts the brim of his hat.
  HELLO[NAME] = [
    { gear: [0, -2], head: [1, 0], ms: 160 },
    { gear: [-2, -8], ...HAT(-1, 1), head: [1, 0], ms: 300 },
    { gear: [-2, -8], ...HAT(-1, 1), head: [1, 0], blink: 1, ms: 160 },
    { gear: [0, -2], ms: 200 }, { ms: 400 },
  ];

  const poster = (k) => pix(17, 10, ["pppppp", "pkkkkp", "pkppkp", "pkkkkp", "pppppp", k ? "prrrrp" : "prrrpp", "pppppp"], { p: POSTER, k: "#5a3418", r: RED });
  const horse = (x, up) => pix(x, 27, up ? ["......hh", ".hhhhhhh", "hhhhhhh.", "h.h..h.h", "h..h.h.."] : ["......hh", ".hhhhhhh", "hhhhhhh.", ".h.hh.h.", ".h.hh.h."], { h: HORSE });
  const bullets = (n) => ["dots", BRASS, ...Array.from({ length: n }, (_, i) => [23 + i * 2, 24]).flat()];
  const canteen = ["dots", "#7a8a6a", 22, 8, 23, 8, 22, 9, 23, 9];

  UNIQUE[NAME] = {
    // Thinking: he chews the straw, it wags up and down, and he squints at nothing.
    think: { loop: true, frames: [0, -1, 0, 1, 0].map((d, k) => ({ head: [0, k === 3 ? 0 : 1], blink: k === 4 ? 1 : 0, vfx: [straw(d)], ms: k === 4 ? 140 : 220 })) },
    // Reading: a wanted poster, and the face on it is his own.
    read: { loop: true, frames: [
      P(LH(16, 15), { head: [0, 1], vfx: poster(0), ms: 700 }),
      P(LH(16, 15), { head: [0, 1], vfx: poster(1), ms: 500 }),
      P(LH(16, 15), { head: [0, 1], blink: 1, vfx: poster(1), ms: 160 }),
    ] },
    // Asking: he pushes the hat back and scratches his head.
    question: { loop: true, frames: [
      P(LH(10, 3), { ...HAT(-1, -1), fx: [["ask", 17, -7, DUST]], ms: 220 }),
      P(LH(11, 2), { ...HAT(-1, -1), fx: [["ask", 17, -7, BRASS]], ms: 220 }),
      P(LH(10, 3), { ...HAT(-1, -1), fx: [["ask", 17, -7, BRASS]], ms: 220 }),
      P(LH(10, 3), { ...HAT(-1, -1), blink: 1, fx: [["ask", 17, -7, DUST]], ms: 140 }),
    ] },
    // Listening: a rumble far off: the dust trembles on the ground and he tips his head to it.
    listen: { loop: true, frames: [
      { head: [1, 1], vfx: [dust(26, 35, 30, 35)], ms: 240 },
      { head: [1, 1], dx: 1, vfx: [dust(25, 34, 29, 35, 32, 34)], ms: 90 },
      { head: [1, 1], vfx: [dust(26, 35, 31, 34)], ms: 300 },
      { head: [1, 1], blink: 1, ms: 120 },
    ] },
    // Speaking: a slow drawl; the straw bobs on every word.
    speak: { loop: true, frames: [
      { vfx: [straw(-1)], fx: [["talk", 18, -6, DUST]], ms: 220 },
      { vfx: [straw(0)], fx: [["talk", 18, -6, DUSTD]], ms: 200 },
      { vfx: [straw(-1)], fx: [["talk", 18, -6, DUST]], ms: 220 },
      { vfx: [straw(0)], blink: 1, ms: 130 }, { vfx: [straw(0)], ms: 300 },
    ] },
    // Dancing: a line-dance step, heel and toe; the spurs throw a spark on every stamp.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => ({
      legs: [{ rows: [23, 35], cols: k % 2 ? [6, 11] : [12, 18], dx: k < 2 ? 1 : -1, dy: -2 }], dx: [0, 1, 0, -1][k],
      fx: [["spark", k % 2 ? 8 : 15, 34, FLASH]], ms: 200,
    })) },
    // Swallowing: a pull from the canteen, head thrown back, and a cough of dust after.
    swallow: { loop: false, frames: [
      P(LH(21, 10), { head: [0, -1], vfx: [canteen], ms: 300 }),
      P(LH(21, 8), { head: [0, -2], vfx: [["dots", "#7a8a6a", 22, 6, 23, 6, 22, 7, 23, 7]], ms: 300 }),
      { head: [0, 0], band: 1, vfx: [dust(25, 7, 27, 6)], ms: 200 },
      { blink: 1, vfx: [dust(28, 4)], ms: 160 }, { ms: 400 },
    ] },
    // Preening: he slaps the dust out of his poncho in clouds.
    preen: { loop: false, frames: [
      P(LH(9, 16), { head: [-1, 1], vfx: [smoke(6, 15, 1)], ms: 180 }),
      P(LH(13, 20), { head: [-1, 1], vfx: [smoke(10, 19, 2), dust(4, 14)], ms: 180 }),
      P(LH(9, 18), { head: [-1, 1], vfx: [smoke(5, 18, 2), dust(14, 21)], ms: 180 }),
      { head: [-1, 1], vfx: [dust(3, 22, 7, 24, 15, 23)], ms: 260 }, { ms: 400 },
    ] },
    // Startled: he jumps and the revolver goes off into the sky; the hat pops up.
    startle: { loop: false, frames: [
      { dy: -2, ...HAT(-3), gear: [0, -6], vfx: [["dots", FLASH, 27, 12, 27, 11, 28, 10], ["dots", WHITE, 27, 10]], fx: [["bang", 14, -8, FLASH]], ms: 110 },
      { dy: -1, ...HAT(-2), gear: [0, -6], vfx: [smoke(28, 9, 1)], fx: [["bang", 14, -8, FLASH]], ms: 140 },
      { gear: [0, -2], vfx: [["dots", SMOKE2, 29, 6]], ms: 300 }, { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Basking: the high sun; he wipes his brow and the heat wavers in the air.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => P(k < 2 ? LH(15, 6) : {}, { head: [0, -1], blink: 1, vfx: [...pix(26, -7, [".s.", "sss", ".s."], { s: SUN }), ["ring", 27, -6, 3, 3, "#d8a838", true], ["dots", "#8a8a96", 2 + k, 12, 4 + k, 11]], fx: k === 2 ? [["drop", 12, 2, "#7cc4ff"]] : [], ms: 400 })) },
    // Threatening: high noon. His fingers twitch over the gun, a tumbleweed blows past, he narrows his
    // eyes.
    threat: { loop: true, frames: [
      P(LH(18, 19), { blink: 1, vfx: [wind(28, 0), ...weed(0)], ms: 300 }),
      P(LH(19, 19), { vfx: [wind(28, 8), ...weed(10)], fx: [["vein", 20, -7, RED]], ms: 140 }),
      P(LH(18, 19), { blink: 1, vfx: [wind(29, 14), ...weed(20)], ms: 300 }),
      P(LH(19, 18), { gear: [0, -1], vfx: [...weed(29)], fx: [["vein", 20, -7, RED]], ms: 200 }),
    ] },
    // Gaping: a long dusty yawn and a fly buzzes right in and out again.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 300 },
      { head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [7, 8], cols: [18, 23], dy: 1 }], vfx: [["dots", INK, 28, 4]], ms: 300 },
      { head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [7, 8], cols: [18, 23], dy: 1 }], vfx: [["dots", INK, 24, 8]], ms: 200 },
      { head: [0, 0], vfx: [["dots", INK, 30, 2]], ms: 200 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    fly: { loop: true, frames: GK.rise([dust(6, 35, 18, 35)]) },
    // Editing: he cuts another notch into the gun's grip with a knife.
    edit: { loop: true, frames: [0, 1, 2, 3].map((k) => P(LH(20 + (k % 2), 20), { gear: [0, -1], head: [1, 2], vfx: [["dots", "#b8c0d0", 21 + (k % 2), 19, 22 + (k % 2), 18], ["dots", DUSTD, ...Array.from({ length: k }, (_, i) => [21 + i, 23]).flat()]], ms: 200 })) },
    // Planning: he stands his bullets up on the ground in a row, counting each one in.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => P(LH(22 + n * 2, 23), { head: [1, 2], blink: k === 4 ? 1 : 0, vfx: [bullets(n), ["dots", "#a87a24", ...Array.from({ length: n }, (_, i) => [23 + i * 2, 25]).flat()]], ms: k === 3 ? 420 : 260 })) },
    // A helper: a whistle through two fingers and his horse gallops in from behind and away.
    subagent: { loop: true, frames: [
      P(LH(20, 9), { head: [1, 0], fx: [["note", 22, -6, BRASS]], ms: 240 }),
      { head: [1, 0], vfx: horse(-6, true), ms: 120 },
      { head: [1, 0], vfx: [...horse(4, false), dust(2, 34)], ms: 110 },
      { head: [1, 0], vfx: [...horse(14, true), dust(12, 34)], ms: 110 },
      { head: [1, 0], vfx: [...horse(24, false), dust(22, 34)], ms: 110 },
      { vfx: [smoke(31, 33, 2)], ms: 200 }, { blink: 1, ms: 300 },
    ] },
    // The web: smoke signals: a small fire, and he lifts the poncho off it to send puff after puff.
    web: { loop: true, frames: [
      { head: [1, 1], vfx: [["dots", FLASH, 27, 34, 28, 33], ["dots", RED, 28, 34]], ms: 200 },
      { head: [1, 0], vfx: [["dots", FLASH, 27, 34, 28, 33], smoke(28, 30, 1)], ms: 200 },
      { head: [1, 0], vfx: [["dots", FLASH, 27, 34], smoke(28, 25, 2)], ms: 200 },
      { head: [1, -1], vfx: [["dots", FLASH, 28, 33], smoke(28, 30, 1), smoke(29, 18, 2)], ms: 200 },
      { head: [1, -1], vfx: [["dots", FLASH, 27, 34], smoke(28, 24, 2), smoke(30, 10, 2)], fx: [["star", 30, -4, FLASH]], ms: 320 },
      { blink: 1, ms: 240 },
    ] },
  };

  BIRDS[NAME] = GK.bird("gyps-rueppelli", { trail: [DUST, DUSTD, BRASS] });
  HEADS[NAME] = { rows: [
    "...hhh...", "hhhhhhhhh", "..FFFFF..", ".ffkekbbb", ".ffffbbbB", "...RHR...",
  ], pal: { h: "#7e4e26", F: "#3a3a2a", f: "#5a5a44", k: INK, e: "#e8a030", b: "#e8d8b0", B: "#8a7a5a", R: "#b82e2a", H: "#b82e2a" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
