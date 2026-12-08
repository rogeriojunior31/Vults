// Real weapon work and spells: a pose hides the drawn weapon and draws that same sprite turned to the
// angle the swing needs (weapons.js), with the arm that holds it; magic and smears go on top, unoutlined.
const AW = W + 34; // an action reaches past the figure: the tile is wider

const R2 = (d) => (d * Math.PI) / 180;
function plot(out, cw, x, y, c) {
  const X = Math.round(x) + PADX, Y = Math.round(y) + M;
  if (X >= 0 && X < cw && Y >= 0 && Y < CH) { out[Y * cw + X] = c; return [X, Y]; }
  return null;
}
function lineOf(x0, y0, x1, y1) {
  const pts = [], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  let px = null;
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
    if (px && x !== px[0] && y !== px[1]) pts.push([x, px[1]]); // 4-connected: a stroke, not dots
    pts.push([x, y]); px = [x, y];
  }
  return pts;
}

// One gear item: ["weapon", hx, hy, angle] (the warrior's own drawn weapon, turned whole),
// ["arm", sx, sy, hx, hy, ramp] (shoulder to hand), ["hand", hx, hy, ramp], ["ball", cx, cy, r], ["string", ...pts]
function drawGear(out, cw, items, ox, oy, war) {
  const ink = [];
  const P = (x, y, c) => { const p = plot(out, cw, x + ox, y + oy, c); if (p) ink.push(p); };
  const thick = (x0, y0, x1, y1, c, side) => {
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    for (const [x, y] of lineOf(x0, y0, x1, y1)) { P(x, y, c); if (side) P(x + (steep ? 1 : 0), y + (steep ? 0 : 1), side); }
  };
  for (const it of items) {
    const [kind] = it;
    if (kind === "flame") {
      // The drawn flame (its own cells and colours), base centre on (x, y); grow shows only its lowest rows.
      const [, fx, fy, grow] = it;
      for (const [x, y, c] of flameCells(war)) if (grow == null || y > 10 - grow) P(fx + x - 24, fy + y - 10, c);
    } else if (kind === "weapon") {
      const [, hx, hy, ang] = it;
      for (const [x, y, c] of weaponAt(war, hx, hy, ang)) P(x, y, c);
    } else if (kind === "arm") {
      const [, sx, sy, hx, hy, ramp] = it, r = RAMPS[ramp];
      thick(sx, sy, hx, hy, r[1], r[0]);
    } else if (kind === "limb") {
      // A brute's arm as wide as the drawn one (a 2 px "arm" reads as a stick on a 40 x 48 body): `w` px
      // across, the upper half in `upper`'s ramp, the forearm in `lower`'s ("chain" for a wound chain),
      // the far edge dark and the near one lit so it stays round.
      const [, sx, sy, hx, hy, w, upper, lower] = it, len = Math.hypot(hx - sx, hy - sy) || 1;
      const ux = (hx - sx) / len, uy = (hy - sy) / len, px = -uy, py = ux, seen = new Set();
      for (let t = 0; t <= len; t += 0.5) for (let o = 0; o < w; o += 0.5) {
        const k = Math.floor(o), x = Math.round(sx + ux * t + px * (o - (w - 1) / 2)), y = Math.round(sy + uy * t + py * (o - (w - 1) / 2));
        if (seen.has(x + "," + y)) continue;
        seen.add(x + "," + y);
        const part = t < len * 0.5 ? upper : lower;
        if (part === "chain") P(x, y, k === 0 || k === w - 1 ? RAMPS.iron[0] : (x + y) % 2 ? RAMPS.iron[2] : RAMPS.steel[2]);
        else { const r = RAMPS[part]; P(x, y, k === 0 ? r[0] : k === w - 1 ? r[2] : k === 1 ? r[2] : r[1]); }
      }
    } else if (kind === "fist") {
      // A 4 x 4 gloved fist round (hx, hy), over whatever it holds.
      const [, hx, hy, ramp] = it, r = RAMPS[ramp], x0 = Math.floor(hx) - 2, y0 = Math.floor(hy) - 2;
      [".gg.", "gGGg", "gGgg", ".gg."].forEach((row, y) => [...row].forEach((c, x) => { if (c !== ".") P(x0 + x, y0 + y, c === "G" ? r[2] : c === "g" ? r[1] : r[0]); }));
    } else if (kind === "hand") {
      const [, hx, hy, ramp] = it, r = RAMPS[ramp];
      P(hx, hy, r[2]); P(hx + 1, hy, r[1]); P(hx, hy + 1, r[1]); P(hx + 1, hy + 1, r[0]);
    } else if (kind === "ball") {
      const [, cx, cy, r] = it;
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        const d = Math.hypot(x, y) / (r + 0.35);
        if (d > 1) continue;
        P(cx + x, cy + y, d > 0.78 ? "#a8261a" : d > 0.52 ? "#ec6a1e" : d > 0.24 ? "#fbb43a" : "#fff1a8");
      }
    } else if (kind === "bolt") {
      const [, x, y] = it;
      P(x - 1, y, "#b04a48"); P(x, y, RAMPS.wood[2]); P(x + 1, y, RAMPS.wood[2]); P(x + 2, y, RAMPS.wood[3]); P(x + 3, y, RAMPS.steel[3]);
    } else if (kind === "string") {
      const pts = it.slice(1);
      for (let i = 0; i + 3 < pts.length; i += 2) for (const [x, y] of lineOf(pts[i], pts[i + 1], pts[i + 2], pts[i + 3])) P(x, y, "#bdb6a6");
    }
  }
  for (const [x, y] of ink) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && nx < cw && ny >= 0 && ny < CH && !out[ny * cw + nx]) out[ny * cw + nx] = K;
  }
}

// Light and magic: ["arc", cx, cy, r, a0, a1, colour, thick], ["ring", cx, cy, rx, ry, colour, dotted],
// ["pillar", x0, x1, y0, y1], ["trail", x0, y0, x1, y1, colour], ["burst", cx, cy, r, colour], ["puff", cx, cy, r]
function drawVfx(out, cw, items, flick) {
  const P = (x, y, c) => plot(out, cw, x, y, c);
  for (const it of items) {
    const [kind] = it;
    if (kind === "arc") {
      const [, cx, cy, r, a0, a1, c, th] = it, n = Math.ceil(Math.abs(a1 - a0) / 3);
      for (let i = 0; i <= n; i++) {
        const a = R2(a0 + ((a1 - a0) * i) / n);
        // The smear is widest at its leading edge and thins behind it.
        const w = Math.max(1, Math.round(th * (i / n)));
        for (let k = 0; k < w; k++) P(cx + Math.cos(a) * (r - k), cy + Math.sin(a) * (r - k), k ? "#bcc6d2" : c);
      }
    } else if (kind === "ring") {
      const [, cx, cy, rx, ry, c, dotted] = it, n = Math.max(12, Math.round((rx + ry) * 3));
      for (let i = 0; i < n; i++) {
        if (dotted && (i + flick) % 3 === 0) continue;
        const a = (i / n) * Math.PI * 2;
        P(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, c);
      }
    } else if (kind === "pillar") {
      const [, x0, x1, y0, y1] = it, mid = (x0 + x1) / 2;
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
        const core = Math.abs(x - mid) <= (x1 - x0) / 4;
        if (!core && (x + y + flick) % 2) continue; // the edge of the light is dithered, the core solid
        P(x, y, core ? "#fff6c8" : "#f2d98a");
      }
    } else if (kind === "trail") {
      const [, x0, y0, x1, y1, c] = it;
      lineOf(x0, y0, x1, y1).forEach(([x, y], i) => { if (i % 2 === 0) P(x, y, c); });
    } else if (kind === "burst") {
      const [, cx, cy, r, c] = it;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + (flick ? 0.2 : 0);
        for (let d = Math.max(1, r - 3); d <= r; d++) P(cx + Math.cos(a) * d, cy + Math.sin(a) * d, d === r ? "#fff1a8" : c);
      }
      P(cx, cy, "#ffffff");
    } else if (kind === "dots") {
      const [, c, ...xy] = it;
      for (let i = 0; i + 1 < xy.length; i += 2) P(xy[i], xy[i + 1], c);
    } else if (kind === "puff") {
      const [, cx, cy, r] = it;
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        const d = Math.hypot(x, y);
        if (d > r || (x + y + flick) % 2) continue;
        P(cx + x, cy + y, d > r * 0.6 ? "#55545f" : "#7c7b86");
      }
    }
  }
}

// A weapon in a hand: the arm from its shoulder, the warrior's own drawn weapon at the grip, the fist over it.
const held = (shoulder, ramp, hx, hy, ang, fist) => [
  ...(shoulder ? [["arm", shoulder[0], shoulder[1], hx, hy, ramp]] : []),
  ["weapon", hx, hy, ang], ["hand", Math.floor(hx) - 1, Math.floor(hy) - 1, fist],
];
const KW = (hx, hy, ang) => held([19, 15], "iron", hx, hy, ang, "iron");
const CM = (hx, hy, ang) => held([19, 13], "robe", hx, hy, ang, "leather");
const SP = (hx, hy, ang) => held(null, null, hx, hy, ang, "leather");
const MACE = { chars: "mxn", cols: [20, 29] }; // the mace and the hand that holds it, not the far hand

// One action per warrior, frame by frame. Coordinates are the figure's cells; the tile is AW wide.
const ACTIONS = {
  // A two-handed overhead cut: wind up behind the helm, a smear across, the point bites the ground.
  "Carrion Knight": [
    { hide: "sgqm", lean: -1, draw: KW(21, 10, -90), ms: 220 },
    { hide: "sgqm", lean: -1, draw: KW(18, 8, -135), glow: 1, ms: 180 },
    { hide: "sgqm", lean: 1, draw: KW(26, 14, 0), vfx: [["arc", 19, 15, 19, -150, 0, "#eef3f7", 3]], glow: 1, ms: 70 },
    { hide: "sgqm", lean: 1, draw: KW(25, 18, 45), vfx: [["arc", 19, 15, 19, -60, 45, "#dfe6ee", 2]], ms: 80 },
    { hide: "sgqm", lean: 1, draw: KW(25, 19, 90), vfx: [["burst", 25, 35, 4, "#ffd25a"]], ms: 140 },
    { hide: "sgqm", lean: 1, draw: KW(25, 19, 90), vfx: [["puff", 27, 34, 2]], ms: 380 },
    { ms: 400 },
  ],
  // A fireball: the flame gathers in a rune circle, the arm drives it out, it bursts far off.
  "Ash Pyromancer": [
    { drop: "ROYW", draw: [["ball", 25, 6, 1]], vfx: [["ring", 25, 6, 4, 4, "#ec6a1e", true]], lamp: { x: 25, y: 6, r: 10, c: "#ffa040" }, ms: 200 },
    { drop: "ROYW", draw: [["ball", 25, 5, 2]], vfx: [["ring", 25, 5, 6, 6, "#fbb43a", true]], lamp: { x: 25, y: 5, r: 13, c: "#ffa040" }, ms: 200 },
    { drop: "ROYW", draw: [["ball", 25, 4, 3]], vfx: [["ring", 25, 4, 7, 7, "#fff1a8", true], ["ring", 25, 4, 5, 5, "#ec6a1e", false]], lamp: { x: 25, y: 4, r: 16, c: "#ffb050" }, ms: 220 },
    { drop: "ROYWn", lean: 1, draw: [["arm", 20, 13, 26, 11, "rust"], ["hand", 26, 10, "leather"], ["ball", 33, 9, 3]],
      vfx: [["trail", 22, 6, 29, 9, "#ec6a1e"]], lamp: { x: 30, y: 9, r: 12, c: "#ffa040" }, ms: 70 },
    { drop: "ROYWn", lean: 1, draw: [["arm", 20, 13, 26, 11, "rust"], ["hand", 26, 10, "leather"], ["ball", 42, 11, 3]],
      vfx: [["trail", 30, 9, 38, 11, "#ec6a1e"]], lamp: null, ms: 70 },
    { drop: "ROYWn", draw: [["arm", 20, 13, 25, 11, "rust"], ["hand", 25, 10, "leather"], ["ball", 51, 13, 3]],
      vfx: [["trail", 39, 11, 47, 13, "#a8261a"]], lamp: null, ms: 70 },
    { drop: "ROYW", vfx: [["burst", 55, 14, 6, "#ec6a1e"], ["ring", 55, 14, 4, 4, "#fbb43a", false]], lamp: null, ms: 110 },
    { drop: "ROYW", vfx: [["ring", 55, 14, 7, 7, "#a8261a", true], ["puff", 55, 14, 3]], lamp: null, ms: 160 },
    { drop: "ROYW", vfx: [["puff", 55, 13, 4]], lamp: null, ms: 220 },
    { ms: 380 },
  ],
  // Aims, looses a bolt that crosses the tile and strikes, then spans the bow again.
  "Dusk Hunter": [
    { gear: [0, -1], ms: 360 },
    { gear: [0, -1], drop: "T", dx: -1, draw: [["bolt", 30, 16]], vfx: [["burst", 26, 16, 3, "#ffd25a"]], ms: 60 },
    { gear: [0, -1], drop: "T", draw: [["bolt", 40, 16]], vfx: [["trail", 30, 16, 38, 16, "#8a8a96"]], ms: 60 },
    { gear: [0, -1], drop: "T", draw: [["bolt", 52, 16]], vfx: [["trail", 42, 16, 50, 16, "#8a8a96"], ["burst", 57, 16, 3, "#bcc6d2"]], ms: 80 },
    { gear: [0, -1], drop: "T", vfx: [["puff", 56, 16, 2]], ms: 160 },
    { drop: "T", hide: "t", draw: [["string", 22, 14, 14, 17, 22, 20], ["hand", 13, 16, "leather"]], ms: 260 },
    { hide: "t", draw: [["string", 22, 14, 17, 17, 22, 20], ["hand", 16, 16, "leather"]], ms: 160 },
    { ms: 400 },
  ],
  // Smite: the mace goes up, light falls on it, it comes down and a column of light strikes the ground.
  "Pale Sun Cleric": [
    { drop: MACE, draw: CM(21.5, 7, -90), glow: 1, ms: 240 },
    { drop: MACE, draw: CM(21.5, 7, -90), vfx: [["pillar", 19, 23, -8, -5], ["ring", 21, -4, 3, 3, "#fff1a8", true]], glow: 1, recolor: { S: "#ffffff" }, ms: 200 },
    { drop: MACE, lean: 1, draw: CM(25.5, 15, 0), vfx: [["arc", 19, 13, 14, -90, 45, "#fff1a8", 2]], glow: 1, ms: 70 },
    { drop: MACE, lean: 1, draw: CM(25.5, 15, 0), vfx: [["pillar", 31, 35, -8, 34], ["ring", 33, 35, 4, 1, "#fff1a8", false]], glow: 1, recolor: { S: "#ffffff" }, ms: 110 },
    { drop: MACE, lean: 1, draw: CM(25.5, 15, 0), vfx: [["pillar", 30, 36, -8, 34], ["ring", 33, 35, 8, 2, "#f2d98a", true], ["burst", 33, 30, 5, "#f2d98a"]], glow: 1, ms: 150 },
    { drop: MACE, draw: CM(24.5, 15, 0), vfx: [["pillar", 32, 34, -8, 34], ["ring", 33, 35, 11, 2, "#d0a64a", true]], ms: 150 },
    { ms: 420 },
  ],
  // A spear thrust over the tower shield: drawn back, driven out, a spark at the point.
  "Ossuary Sentinel": [
    { hide: "xpn", gear: [-1, 0], draw: SP(8.5, 12, 0), ms: 220 },
    { hide: "xpn", gear: [-1, 0], lean: -1, draw: SP(5.5, 12, 0), ms: 160 },
    { hide: "xpn", gear: [1, 0], lean: 1, draw: SP(16.5, 12, 0), vfx: [["trail", -1, 10, 12, 10, "#8a8a96"], ["trail", 0, 14, 12, 14, "#8a8a96"]], ms: 70 },
    { hide: "xpn", gear: [1, 0], lean: 1, draw: SP(16.5, 12, 0), vfx: [["burst", 37, 12, 4, "#ffd25a"]], ms: 130 },
    { hide: "xpn", draw: SP(11.5, 12, 0), ms: 200 },
    { ms: 400 },
  ],
};
