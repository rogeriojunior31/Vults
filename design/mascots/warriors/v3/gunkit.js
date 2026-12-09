// Era IV's shared pieces for the clips: muzzle flashes, shots, spent brass, smoke, money and the
// take-off. Every Gunslinger file builds on these so a shot looks the same whoever fires it.
const GK = (() => {
  const BRASS = "#e8b84a", BRASS2 = "#fff1a8", FLASH = "#ffd25a", WHITE = "#fff6c8", SMOKE = "#9a9aa4", SMOKE2 = "#6e6e78", EMBER = "#ff7a2a";
  const RED = "#dc4a3a", CASH = "#5a9a50", CASH2 = "#8ac878", GOLD = "#f2cc5a", INK = "#141218";
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // A muzzle flash at (x, y), pointing right; big for a shotgun or a launcher.
  const flash = (x, y, big) => big
    ? [["dots", FLASH, x, y - 1, x, y + 1, x + 1, y - 2, x + 1, y + 2, x + 2, y, x + 3, y, x + 1, y], ["dots", WHITE, x, y, x + 1, y - 1, x + 1, y + 1, x + 2, y - 1, x + 2, y + 1]]
    : [["dots", FLASH, x, y - 1, x, y + 1, x + 2, y], ["dots", WHITE, x, y, x + 1, y]];
  const shot = (x0, y, x1, c = BRASS2) => ["trail", x0, y, x1, y, c];
  const shell = (x, y, c = BRASS) => ["dots", c, x, y, x, y + 1];
  const smoke = (x, y, r = 1) => ["puff", x, y, r];
  const wisp = (x, y) => ["dots", SMOKE, x, y, x + 1, y - 1, x, y - 2];
  const bill = (x, y) => ["dots", CASH, x, y, x + 1, y, x + 2, y, x, y + 1, x + 2, y + 1, x + 1, y + 1].concat([]);
  const bills = (...xy) => { const out = []; for (let i = 0; i < xy.length; i += 2) out.push(["dots", CASH, xy[i], xy[i + 1], xy[i] + 1, xy[i + 1], xy[i] + 2, xy[i + 1]], ["dots", CASH2, xy[i] + 1, xy[i + 1] + 1]); return out; };
  const coins = (...xy) => ["dots", GOLD, ...xy];
  // A free hand on a drawn arm from (sx, sy); `drop` takes the drawn one away first.
  const hand = (sx, sy, x, y, sleeve, skin, drop) => ({ ...(drop ? { drop } : {}), draw: [["arm", sx, sy, x, y, sleeve], ["hand", x, y, skin]] });
  // The bird for a Gunslinger's flight: gun-smoke round it and brass falling behind.
  const bird = (id, extra = {}) => ({
    id, edge: ["#4a4a58"], essence: [SMOKE, SMOKE2], trail: [BRASS, SMOKE, SMOKE2],
    colours: () => ({}), marks: () => {},
    aura: (nx, ny, w, f) => [["dots", SMOKE2, ...scatter(nx, ny + 3, w / 2, 7, 5, f % 5)], ["dots", BRASS, ...scatter(nx, ny + 4, w / 2 - 2, 5, 3, 70 + (f % 5))]],
    ...extra,
  });
  // A take-off on gun-smoke: he crouches, kicks off and rises, the smoke under his feet.
  const rise = (extra = []) => [
    { band: 1, vfx: [["dots", SMOKE2, 7, 35, 17, 35]], ms: 160 },
    { dy: -1, vfx: [smoke(9, 35, 2), smoke(16, 35, 2), ...extra], ms: 120 },
    { dy: -3, vfx: [smoke(8, 37, 2), smoke(17, 37, 2), ["dots", SMOKE, 12, 38]], ms: 140 },
    { dy: -5, vfx: [smoke(10, 39, 1), smoke(15, 40, 1)], ms: 160 },
    { dy: -6, vfx: [["dots", SMOKE2, 11, 41, 14, 42]], ms: 180 },
  ];
  // A "!" two pixels wide with its top at (x, y).
  const bang = (x, y, c) => ["dots", c, x, y, x + 1, y, x, y + 1, x + 1, y + 1, x, y + 2, x + 1, y + 2, x, y + 3, x + 1, y + 3, x, y + 5, x + 1, y + 5, x, y + 6, x + 1, y + 6];
  return { BRASS, BRASS2, FLASH, WHITE, SMOKE, SMOKE2, EMBER, RED, CASH, CASH2, GOLD, INK, P, flash, shot, shell, smoke, wisp, bill, bills, coins, hand, bird, rise, bang };
})();
