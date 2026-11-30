// Draws the Windows installer's pages as BMPs (NSIS shows only bitmaps) and writes their layout as
// NSIS defines, so the live text, buttons and Zeca's frames in app/installer/vults-ui.nsh sit on
// the art. Text is never drawn here: it stays live, in the installer's language, on flat ground or
// fills whose colours the .nsh repeats. A logical rectangle lands on pixel floor(v * scale / 100)
// at each scale, here and in the .nsh alike.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? join(root, 'target/windows-installer'));
const zeca = JSON.parse(await readFile(join(root, 'ui/src/character/zeca/zeca.json'), 'utf8'));

// Dark theme roles (ui/src/themes.css), and the buttons' hover fills.
const BG = '#000000', RAISED = '#1c1e22', RAISED_HOVER = '#383b43', BORDER = '#2a2c31', LINE = '#26272d', FG = '#f5f6f8', FG_HOVER = '#d4d7dd';
export const W = 720, H = 460, SCALES = [100, 125, 150, 175, 200];
const CELL = 5, PERCH = 20; // Zeca's cell size in logical px; rows from his top-left to the wire.
const TICK = 100; // ms per animation tick in the .nsh

const L = {
  version: [520, 20, 148, 20],
  close: [676, 12, 32, 32],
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
  notice: [40, 350, 460, 20],
};

const wireY = x => 132 + 16 * (1 - ((x - W / 2) / (W / 2)) ** 2); // a slight sag between two poles

// Each page: Zeca's clips (the first plays once, the last loops), where he is, and the progress track.
const PAGES = {
  welcome: { clips: ['hello', 'idle'], x: 52, perched: true },
  progress: { clips: ['run'], x: 52, perched: true, progress: true, still: true },
  done: { clips: ['done', 'idle'], x: 52, perched: true },
  unconfirm: { clips: ['listen'], x: 52, perched: true },
  unprogress: { clips: ['idle'], x: 52, perched: true, progress: true, still: true },
  unbye: { clips: ['fly'], x: 470, perched: false },
};

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const px = (v, scale) => Math.floor(v * scale / 100);

function canvas(w, h, scale) {
  const c = { w, h, s: scale / 100, px: new Float32Array(w * h * 3) };
  const [r, g, b] = rgb(BG);
  for (let i = 0; i < w * h; i++) c.px.set([r, g, b], i * 3);
  return c;
}

function blend(c, x, y, color, a) {
  if (x < 0 || y < 0 || x >= c.w || y >= c.h || a <= 0) return;
  const i = (y * c.w + x) * 3, [r, g, b] = rgb(color);
  c.px[i] += (r - c.px[i]) * a; c.px[i + 1] += (g - c.px[i + 1]) * a; c.px[i + 2] += (b - c.px[i + 2]) * a;
}

// A rounded rectangle with 4x4 supersampled edges; `stroke` draws only its outline.
function roundRect(c, [x, y, w, h], radius, color, stroke = 0) {
  const X = x * c.s, Y = y * c.s, Wd = w * c.s, Ht = h * c.s, R = radius * c.s, T = stroke * c.s;
  const inside = (qx, qy, inset) => {
    const r = Math.max(0, R - inset), x0 = X + inset, y0 = Y + inset, x1 = X + Wd - inset, y1 = Y + Ht - inset;
    if (qx < x0 || qx > x1 || qy < y0 || qy > y1) return false;
    const cx = Math.min(Math.max(qx, x0 + r), x1 - r), cy = Math.min(Math.max(qy, y0 + r), y1 - r);
    return (qx - cx) ** 2 + (qy - cy) ** 2 <= r * r;
  };
  for (let py = Math.floor(Y); py < Math.ceil(Y + Ht); py++) for (let p = Math.floor(X); p < Math.ceil(X + Wd); p++) {
    let hit = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      const qx = p + (sx + 0.5) / 4, qy = py + (sy + 0.5) / 4;
      if (inside(qx, qy, 0) && !(T && inside(qx, qy, T))) hit++;
    }
    blend(c, p, py, color, hit / 16);
  }
}

function wire(c) {
  for (let x = 0; x < c.w; x++) {
    const y = wireY(x / c.s) * c.s, t = 1.5 * c.s;
    for (let py = Math.floor(y - t); py <= Math.ceil(y + t); py++)
      blend(c, x, py, LINE, Math.max(0, Math.min(1, t / 2 + 0.5 - Math.abs(py + 0.5 - y))));
  }
}

const partWidth = p => Math.max(...zeca.parts[p].map(r => r.length));

// Zeca's top-left on the page, fixed for the page so his frames do not wobble.
function anchor(page) {
  const first = zeca.clips[page.clips[0]].frames[0];
  const width = Math.max(...first.layers.map(([p, x]) => x + partWidth(p)));
  return { x: page.x, y: page.perched ? wireY(page.x + (width * CELL) / 2) - PERCH * CELL : 34 };
}

// One frame of Zeca at whole pixels per cell, as the app draws him (sprites.ts drawFrame).
function bird(c, page, frame) {
  const cell = Math.max(1, Math.round(CELL * c.s)), at = anchor(page);
  const ox = Math.round(at.x * c.s), oy = Math.round(at.y * c.s);
  for (const [part, lx, ly] of frame.layers) zeca.parts[part].forEach((row, r) => [...row].forEach((ch, col) => {
    const color = zeca.palette[ch];
    if (!color || ch === '.') return;
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++)
      blend(c, ox + (frame.dx + lx + col) * cell + x, oy + (frame.dy + ly + r) * cell + y, color, 1);
  }));
}

// The frames a page cycles through, and its timeline: one character per tick naming a frame.
function timeline(page) {
  const frames = [], ticks = [];
  let loop = 0;
  page.clips.forEach((name, i) => {
    if (i === page.clips.length - 1) loop = ticks.length;
    for (const f of zeca.clips[name].frames) {
      // Clips repeat the same pose as separate frames: one image each pose.
      const key = JSON.stringify([f.dx, f.dy, f.layers]);
      let n = frames.findIndex(g => JSON.stringify([g.dx, g.dy, g.layers]) === key);
      if (n < 0) { n = frames.length; frames.push(f); }
      for (let k = 0; k < Math.max(1, Math.round(f.ms / TICK)); k++) ticks.push(n);
    }
  });
  const KEYS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (frames.length > KEYS.length) throw new Error('installer-art: too many frames for one page.');
  return { frames, seq: ticks.map(n => KEYS[n]).join(''), loop };
}

// The logical box every frame of the page fits in, padded a cell: the animated area.
function birdBox(page, frames) {
  const at = anchor(page);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of frames) for (const [part, lx, ly] of f.layers) {
    x0 = Math.min(x0, f.dx + lx); y0 = Math.min(y0, f.dy + ly);
    x1 = Math.max(x1, f.dx + lx + partWidth(part)); y1 = Math.max(y1, f.dy + ly + zeca.parts[part].length);
  }
  const x = Math.max(0, Math.floor(at.x + (x0 - 1) * CELL)), y = Math.max(0, Math.floor(at.y + (y0 - 1) * CELL));
  return [x, y, Math.min(W, Math.ceil(at.x + (x1 + 1) * CELL)) - x, Math.min(H, Math.ceil(at.y + (y1 + 1) * CELL)) - y];
}

function page(def, scale, frame) {
  const c = canvas(px(W, scale), px(H, scale), scale);
  wire(c);
  bird(c, def, frame);
  if (def.progress) roundRect(c, L.progress, 3, RAISED);
  return c;
}

function crop(c, [x, y, w, h], scale) {
  const out = canvas(px(w, scale), px(h, scale), scale), X = px(x, scale), Y = px(y, scale);
  for (let r = 0; r < out.h; r++) for (let q = 0; q < out.w; q++) {
    const i = ((Y + r) * c.w + X + q) * 3, o = (r * out.w + q) * 3;
    out.px[o] = c.px[i]; out.px[o + 1] = c.px[i + 1]; out.px[o + 2] = c.px[i + 2];
  }
  return out;
}

function shape(rect, fill, border, scale) {
  const c = canvas(px(rect[2], scale), px(rect[3], scale), scale);
  roundRect(c, [0, 0, rect[2], rect[3]], 7, fill);
  if (border) roundRect(c, [0, 0, rect[2], rect[3]], 7, border, 1);
  return c;
}

function check(on, scale, ring = false) {
  const c = canvas(px(18, scale), px(18, scale), scale);
  const line = (x0, y0, x1, y1) => { // a 2px stroke, supersampled
    for (let py = 0; py < c.h; py++) for (let p = 0; p < c.w; p++) {
      let hit = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const qx = (p + (sx + 0.5) / 4) / c.s, qy = (py + (sy + 0.5) / 4) / c.s;
        const t = Math.max(0, Math.min(1, ((qx - x0) * (x1 - x0) + (qy - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2)));
        if ((qx - x0 - t * (x1 - x0)) ** 2 + (qy - y0 - t * (y1 - y0)) ** 2 <= 1) hit++;
      }
      blend(c, p, py, BG, hit / 16);
    }
  };
  roundRect(c, [0, 0, 18, 18], 4, on ? FG : RAISED);
  if (on) { line(4.5, 9.5, 7.5, 12.5); line(7.5, 12.5, 13.5, 5.5); }
  else roundRect(c, [0, 0, 18, 18], 4, '#4a4d55', 1);
  // Lit (pointer or keyboard focus): a light ring inside the box's edge.
  if (ring) roundRect(c, [0, 0, 18, 18], 4, on ? BG : FG, on ? 1.5 : 2);
  return c;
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

await mkdir(join(out, 'art'), { recursive: true });
const defines = [`!define VI_W ${W}`, `!define VI_H ${H}`, `!define VI_TICK ${TICK}`,
  ...Object.entries(L).flatMap(([k, v]) => ['X', 'Y', 'W', 'H'].map((a, i) => `!define VI_${k.toUpperCase()}_${a} ${v[i]}`))];
let images = 0;
const save = async (name, c) => { await writeFile(join(out, 'art', name), bmp(c)); images++; };
for (const [name, def] of Object.entries(PAGES)) {
  const { frames, seq, loop } = timeline(def);
  const box = birdBox(def, frames);
  ['X', 'Y', 'W', 'H'].forEach((a, i) => defines.push(`!define VI_${name.toUpperCase()}_BIRD_${a} ${box[i]}`));
  defines.push(`!define VI_${name.toUpperCase()}_SEQ "${seq}"`, `!define VI_${name.toUpperCase()}_LOOP ${loop}`, `!define VI_${name.toUpperCase()}_FRAMES ${frames.length}`);
  for (const scale of SCALES) {
    const first = page(def, scale, frames[0]);
    await save(`${name}@${scale}.bmp`, first);
    // The files page has no timer of its own (vults-ui.nsh): it shows the first frame only.
    if (!def.still) for (let n = 0; n < frames.length; n++) await save(`${name}-z${n}@${scale}.bmp`, crop(n ? page(def, scale, frames[n]) : first, box, scale));
  }
}
for (const scale of SCALES) {
  await save(`primary@${scale}.bmp`, shape(L.primary, FG, null, scale));
  await save(`primary-hover@${scale}.bmp`, shape(L.primary, FG_HOVER, null, scale));
  await save(`secondary@${scale}.bmp`, shape(L.secondary, RAISED, BORDER, scale));
  await save(`secondary-hover@${scale}.bmp`, shape(L.secondary, RAISED_HOVER, BORDER, scale));
  await save(`chk-on@${scale}.bmp`, check(true, scale));
  await save(`chk-off@${scale}.bmp`, check(false, scale));
  await save(`chk-on-focus@${scale}.bmp`, check(true, scale, true));
  await save(`chk-off-focus@${scale}.bmp`, check(false, scale, true));
}
defines.push(`!define VI_ART "${join(out, 'art')}"`);
await writeFile(join(out, 'layout.nsh'), defines.join('\n') + '\n');
console.log(`installer art: ${images} images in ${join(out, 'art')}`);
