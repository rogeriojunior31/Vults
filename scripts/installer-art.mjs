// Draws the Windows installer's pages as BMPs (NSIS shows only bitmaps) and writes their layout as
// NSIS defines, so the live text and hit areas in app/installer/vults-ui.nsh sit on the art.
// Text is never drawn here: it stays live, in the installer's language, on flat ground or fills
// whose colours the .nsh repeats.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? join(root, 'target/windows-installer'));
const zeca = JSON.parse(await readFile(join(root, 'ui/src/character/zeca/zeca.json'), 'utf8'));

// Dark theme roles (ui/src/themes.css).
const BG = '#000000', RAISED = '#1c1e22', BORDER = '#2a2c31', LINE = '#202127', DIM = '#9398a1', FG = '#f5f6f8';
export const W = 720, H = 460, SCALES = [100, 125, 150, 175, 200];
const CELL = 5, PERCH = 20; // Zeca's cell size in logical px; rows from his top-left to the wire.

const L = {
  close: [676, 12, 32, 32], // a live glyph (vults-ui.nsh)
  title: [40, 182, 640, 40],
  body: [40, 226, 600, 64],
  detail: [40, 300, 640, 20],
  link: [40, 324, 400, 20],
  progress: [40, 304, 640, 6],
  status: [40, 320, 640, 20],
  check: [40, 302, 18, 18],
  checkLabel: [66, 300, 560, 22],
  checkNote: [66, 324, 600, 40],
  primary: [520, 392, 160, 40],
  secondary: [348, 392, 160, 40],
  footLink: [40, 402, 280, 20],
};

const wireY = x => 132 + 16 * (1 - ((x - W / 2) / (W / 2)) ** 2); // a slight sag between two poles

// page: [Zeca clip, frame, x, perched, buttons, close, progress]
const PAGES = {
  welcome: { clip: 'hello', frame: 1, x: 52, perched: true, buttons: ['primary'] },
  progress: { clip: 'run', frame: 0, x: 52, perched: true, buttons: [], progress: true },
  done: { clip: 'dance', frame: 1, x: 52, perched: true, buttons: ['primary', 'secondary'] },
  unconfirm: { clip: 'listen', frame: 0, x: 52, perched: true, buttons: ['primary', 'secondary'] },
  unprogress: { clip: 'idle', frame: 0, x: 52, perched: true, buttons: [], progress: true },
  unbye: { clip: 'fly', frame: 1, x: 470, perched: false, buttons: ['primary'] },
};

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

function canvas(scale) {
  const w = Math.round(W * scale / 100), h = Math.round(H * scale / 100);
  const px = new Float32Array(w * h * 3);
  const [r, g, b] = rgb(BG);
  for (let i = 0; i < w * h; i++) px.set([r, g, b], i * 3);
  return { w, h, s: scale / 100, px };
}

function blend(c, x, y, color, a) {
  if (x < 0 || y < 0 || x >= c.w || y >= c.h || a <= 0) return;
  const i = (y * c.w + x) * 3, [r, g, b] = rgb(color);
  c.px[i] += (r - c.px[i]) * a; c.px[i + 1] += (g - c.px[i + 1]) * a; c.px[i + 2] += (b - c.px[i + 2]) * a;
}

// A rounded rectangle with 4x4 supersampled edges; `stroke` draws only its outline.
function roundRect(c, [x, y, w, h], radius, color, stroke = 0) {
  const X = x * c.s, Y = y * c.s, Wd = w * c.s, Ht = h * c.s, R = radius * c.s, T = stroke * c.s;
  const inside = (px, py, inset) => {
    const r = Math.max(0, R - inset), x0 = X + inset, y0 = Y + inset, x1 = X + Wd - inset, y1 = Y + Ht - inset;
    if (px < x0 || px > x1 || py < y0 || py > y1) return false;
    const cx = Math.min(Math.max(px, x0 + r), x1 - r), cy = Math.min(Math.max(py, y0 + r), y1 - r);
    return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
  };
  for (let py = Math.floor(Y); py < Math.ceil(Y + Ht); py++) for (let px = Math.floor(X); px < Math.ceil(X + Wd); px++) {
    let hit = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      const qx = px + (sx + 0.5) / 4, qy = py + (sy + 0.5) / 4;
      if (inside(qx, qy, 0) && !(T && inside(qx, qy, T))) hit++;
    }
    blend(c, px, py, color, hit / 16);
  }
}

// A thick line from (x0,y0) to (x1,y1), supersampled.
function line(c, x0, y0, x1, y1, width, color) {
  const [a, b, d] = [x0 * c.s, y0 * c.s, width * c.s / 2], [e, f] = [x1 * c.s, y1 * c.s];
  const len2 = (e - a) ** 2 + (f - b) ** 2;
  for (let py = Math.floor(Math.min(b, f) - d - 1); py <= Math.ceil(Math.max(b, f) + d + 1); py++)
    for (let px = Math.floor(Math.min(a, e) - d - 1); px <= Math.ceil(Math.max(a, e) + d + 1); px++) {
      let hit = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const qx = px + (sx + 0.5) / 4, qy = py + (sy + 0.5) / 4;
        const t = Math.max(0, Math.min(1, ((qx - a) * (e - a) + (qy - b) * (f - b)) / len2));
        if ((qx - a - t * (e - a)) ** 2 + (qy - b - t * (f - b)) ** 2 <= d * d) hit++;
      }
      blend(c, px, py, color, hit / 16);
    }
}

function wire(c) {
  for (let px = 0; px < c.w; px++) {
    const y = wireY(px / c.s) * c.s, t = 1.5 * c.s;
    for (let py = Math.floor(y - t); py <= Math.ceil(y + t); py++) {
      const cover = Math.max(0, Math.min(1, t / 2 + 0.5 - Math.abs(py + 0.5 - y)));
      blend(c, px, py, LINE, cover);
    }
  }
}

// Zeca at an integer pixel size per cell, as the app draws him (sprites.ts drawFrame).
function bird(c, page) {
  const frame = zeca.clips[page.clip].frames[page.frame];
  const cell = Math.max(1, Math.round(CELL * c.s));
  const width = Math.max(...frame.layers.map(([p, x]) => x + Math.max(...zeca.parts[p].map(r => r.length))));
  const footX = page.x + (width * CELL) / 2;
  const top = page.perched ? wireY(footX) - PERCH * CELL : 34;
  const ox = Math.round(page.x * c.s), oy = Math.round(top * c.s);
  for (const [part, lx, ly] of frame.layers) {
    const grid = zeca.parts[part];
    grid.forEach((row, r) => [...row].forEach((ch, col) => {
      const color = zeca.palette[ch];
      if (!color || ch === '.') return;
      for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++)
        blend(c, ox + (frame.dx + lx + col) * cell + x, oy + (frame.dy + ly + r) * cell + y, color, 1);
    }));
  }
}

function bmp(c) {
  const stride = Math.ceil(c.w * 3 / 4) * 4, size = 54 + stride * c.h, buf = Buffer.alloc(size);
  buf.write('BM', 0); buf.writeUInt32LE(size, 2); buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14); buf.writeInt32LE(c.w, 18); buf.writeInt32LE(c.h, 22);
  buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(stride * c.h, 34);
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
    const i = ((c.h - 1 - y) * c.w + x) * 3, o = 54 + y * stride + x * 3; // bottom-up, BGR
    for (let k = 0; k < 3; k++) buf[o + 2 - k] = Math.round(Math.max(0, Math.min(255, c.px[i + k])));
  }
  return buf;
}

function page(name, def, scale) {
  const c = canvas(scale);
  wire(c);
  bird(c, def);
  if (def.progress) roundRect(c, L.progress, 3, RAISED);
  if (def.buttons.includes('primary')) roundRect(c, L.primary, 7, FG);
  if (def.buttons.includes('secondary')) { roundRect(c, L.secondary, 7, RAISED); roundRect(c, L.secondary, 7, BORDER, 1); }
  return bmp(c);
}

function check(on, scale) {
  const c = { w: Math.round(18 * scale / 100), h: Math.round(18 * scale / 100), s: scale / 100, px: null };
  c.px = new Float32Array(c.w * c.h * 3);
  roundRect(c, [0, 0, 18, 18], 4, on ? FG : RAISED);
  if (on) { line(c, 4.5, 9.5, 7.5, 12.5, 2, BG); line(c, 7.5, 12.5, 13.5, 5.5, 2, BG); }
  else roundRect(c, [0, 0, 18, 18], 4, '#4a4d55', 1);
  return bmp(c);
}

await mkdir(join(out, 'art'), { recursive: true });
for (const scale of SCALES) {
  for (const [name, def] of Object.entries(PAGES)) await writeFile(join(out, 'art', `${name}@${scale}.bmp`), page(name, def, scale));
  await writeFile(join(out, 'art', `chk-on@${scale}.bmp`), check(true, scale));
  await writeFile(join(out, 'art', `chk-off@${scale}.bmp`), check(false, scale));
}
const defines = [`!define VI_W ${W}`, `!define VI_H ${H}`,
  ...Object.entries(L).flatMap(([k, v]) => ['X', 'Y', 'W', 'H'].map((a, i) => `!define VI_${k.toUpperCase()}_${a} ${v[i]}`)),
  `!define VI_ART "${join(out, 'art')}"`];
await writeFile(join(out, 'layout.nsh'), defines.join('\n') + '\n');
console.log(`installer art: ${Object.keys(PAGES).length + 2} images x ${SCALES.length} scales in ${join(out, 'art')}`);
