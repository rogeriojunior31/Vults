// Era V's shared pieces for the clips: the cyan light, bits of data, little screens, check marks and a
// take-off on thrusters. Every Techno file builds on these so the machine light reads the same on all four.
const TK = (() => {
  const CY = "#3ae0ff", CY2 = "#d2fbff", CYD = "#1a8aa8", DEEP = "#123a46", MAG = "#ff4ad8", RED = "#ff4a5a";
  const GREEN = "#5aff9a", WHITE = "#f4f8fc", INK = "#141218", AMBER = "#ffb040", SPARK = "#ffd25a";
  const { P, hand, bang, smoke } = GK;
  // Bits of data: a run of single px, every other one bright, along a line.
  const bits = (x0, y0, x1, y1, k = 0) => {
    const out = [[], []], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
    for (let i = 0; i <= n; i += 2) out[(i / 2 + k) % 2].push(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n));
    return [["dots", CY, ...out[0]], ["dots", CY2, ...out[1]]];
  };
  // A green check mark with its corner at (x, y).
  const check = (x, y, c = GREEN) => ["dots", c, x - 2, y - 2, x - 1, y - 1, x, y, x + 1, y - 1, x + 2, y - 2, x + 3, y - 3, x + 4, y - 4];
  // A small battery, n of 3 bars full.
  const battery = (x, y, n) => [...pix(x, y, ["wwwww.", "w...ww", "wwwww."], { w: "#9aa4b0" }),
    ["dots", n > 1 ? GREEN : RED, ...[[x + 1, y + 1], [x + 2, y + 1], [x + 3, y + 1]].slice(0, Math.max(1, n)).flat()]];
  // A cyan "?" made of dots, the way a screen would draw it.
  const ask = (x, y, c = CY) => ["dots", c, x, y + 1, x + 1, y, x + 2, y, x + 3, y + 1, x + 3, y + 2, x + 2, y + 3, x + 1, y + 4, x + 1, y + 6];
  // The bird for a Techno flight: cyan bits round it and a thruster trail behind.
  const bird = (id, extra = {}) => ({
    id, edge: ["#2a3a48"], essence: [CY, CYD], trail: [CY2, CY, CYD],
    colours: () => ({}), marks: () => {},
    aura: (nx, ny, w, f) => [["dots", CYD, ...scatter(nx, ny + 3, w / 2, 7, 5, f % 5)], ["dots", CY2, ...scatter(nx, ny + 4, w / 2 - 2, 5, 3, 70 + (f % 5))]],
    ...extra,
  });
  // A take-off on thrusters in the boots: they light, blue flame grows under the feet and up he goes.
  const jet = ([a, b], y, n) => [CY2, CY, CYD].slice(0, n).map((c, i) => ["dots", c, a, y + i, a + 1, y + i, b, y + i, b + 1, y + i]);
  // `feet` is the x of each boot's middle.
  const rise = (feet = [9, 15], extra = []) => [
    { band: 1, vfx: jet(feet, 36, 1), ms: 160 },
    { dy: -1, vfx: [...jet(feet, 36, 2), ...extra], ms: 120 },
    { dy: -3, vfx: jet(feet, 38, 3), lamp: { x: feet[0] + 3, y: 37, r: 6, c: CY }, ms: 140 },
    { dy: -5, vfx: jet(feet, 40, 3), ms: 160 },
    { dy: -6, vfx: jet(feet, 41, 2), ms: 180 },
  ];
  return { CY, CY2, CYD, DEEP, MAG, RED, GREEN, WHITE, INK, AMBER, SPARK, P, hand, bang, smoke, bits, check, battery, ask, bird, rise };
})();
