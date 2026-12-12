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
    } else if (kind === "sleeve") {
      // A jacket arm that bends: shoulder, an elbow that hangs low (a straight 2 px line read as a
      // stick), the lit edge outside so it reads over a dark coat, and a shirt cuff at the wrist.
      const [, sx, sy, hx, hy, ramp, cuff, wide] = it, r = RAMPS[ramp], L = 10, d = Math.hypot(hx - sx, hy - sy) || 1;
      const mx = (sx + hx) / 2, my = (sy + hy) / 2, h = d < L ? Math.min(4, Math.sqrt((L / 2) ** 2 - (d / 2) ** 2)) : 0;
      let px = -(hy - sy) / d, py = (hx - sx) / d;
      if (py < 0 || (py === 0 && px * (mx - 14) < 0)) { px = -px; py = -py; }
      const ex = Math.round(mx + px * h), ey = Math.round(my + py * h);
      thick(sx, sy, ex, ey, r[3], r[1]);
      thick(ex, ey, hx, hy, r[3], r[1]);
      // A wide sleeve (a loose shirt): a third, shaded row under the lit edge.
      if (wide) { const sh = (x0, y0, x1, y1) => { const st = Math.abs(y1 - y0) > Math.abs(x1 - x0); for (const [x, y] of lineOf(x0, y0, x1, y1)) P(x + (st ? 2 : 0), y + (st ? 0 : 2), r[0]); }; sh(sx, sy, ex, ey); sh(ex, ey, hx, hy); }
      if (cuff) { const cx = Math.round(hx - (hx - ex) / (Math.hypot(hx - ex, hy - ey) || 1)), cy = Math.round(hy - (hy - ey) / (Math.hypot(hx - ex, hy - ey) || 1)); P(cx, cy, RAMPS[cuff][2]); }
    } else if (kind === "glove") {
      // A 3 x 3 glove with a thumb; `up` turns the palm to you.
      const [, hx, hy, ramp, up] = it, r = RAMPS[ramp];
      (up ? ["g.g", "GGg", "gGg"] : [".Gg", "GGg", "gg."]).forEach((row, y) => [...row].forEach((c, x) => { if (c !== ".") P(hx + x - 1, hy + y - 1, c === "G" ? r[3] : r[1]); }));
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

// One action per warrior, frame by frame. Coordinates are the figure's cells; the tile is AW wide.
const ACTIONS = {
};

// The arm most warriors pose: the one drawn in the body leaves (`drop`), a jointed sleeve runs from the
// shoulder (sx, sy) to a gloved hand at (x, y), `up` turning its palm to you; `cuff`, a ramp at the wrist.
function gloveArm(sleeve, glove, cuff = null) {
  return (sx, sy, drop) => (x, y, up) => ({ drop, draw: [["sleeve", sx, sy, x, y, sleeve, cuff, 1], ["glove", x, y, glove, up]] });
}
