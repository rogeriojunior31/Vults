// Renders each Christmas vulture's body (or a frame of a clip) to a PNG, for review:
//   node design/mascots/natal/still.mjs <out dir> [scale] [clip]
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { deflateSync, crc32 } from "node:zlib";
import { natal } from "./load.mjs";

const [out = ".", scale = "6", clipName] = process.argv.slice(2);
const S = +scale;
const V = natal();

function png(w, h, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

function draw(frames) {
  // frames: [{ px, cw }]: laid side by side on the page's background.
  const gap = 2, ch = frames[0].px.length / frames[0].cw;
  const width = frames.reduce((s, f) => s + f.cw + gap, gap), height = ch + gap * 2;
  const buf = Buffer.alloc(width * S * height * S * 4);
  const put = (x, y, hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) {
      const o = ((y * S + dy) * width * S + x * S + dx) * 4;
      buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; buf[o + 3] = 255;
    }
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) put(x, y, "#1a1b20");
  let ox = gap;
  for (const f of frames) {
    for (let p = 0; p < f.px.length; p++) if (f.px[p]) put(ox + (p % f.cw), gap + Math.floor(p / f.cw), f.px[p]);
    ox += f.cw + gap;
  }
  return png(width * S, height * S, buf);
}

mkdirSync(out, { recursive: true });
for (const war of V.WARRIORS) {
  V.useSize(war);
  let frames;
  if (clipName) {
    const set = V.clipSetOf(war), clip = set[clipName];
    frames = clip.frames.map((f, i) => ({ px: V.render(war, f, i % 2, clip.cw ?? 36), cw: clip.cw ?? 36 }));
  } else frames = [{ px: V.render(war, {}, 0, 36), cw: 36 }];
  writeFileSync(join(out, `${war.id}${clipName ? "-" + clipName : ""}.png`), draw(frames));
}
console.log(V.WARRIORS.map((w) => w.id).join(" "));
