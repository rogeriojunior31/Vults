// One icon language (DESIGN.md, Icons): Lucide through icon() in ui/src/island/icons.ts, brands
// through brandMark() in ui/src/brands.ts, the pixel characters as they are. This check fails when a
// file gains a text glyph used as an icon (✓ ✕ ▾ ↗ ↻ ● …) or a hand-drawn SVG outside those files.
// What exists today is the baseline (scripts/icons-baseline.json), to be redrawn surface by surface
// (I2 to I4); a file may only go down. `node scripts/check-icons.mjs --write` records the new floor
// after a file got better, never to let a new glyph in.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const src = path.join(root, "ui", "src");
const baselineFile = path.join(here, "icons-baseline.json");

/** Glyphs that stand in for an icon. Arrows inside a sentence (Settings → Chat) are words. */
const GLYPH = /[✓✔✕✖×▾▸▴◂↗↻⟳⎇●○★☆⌃]/gu;
/** Hand-drawn vector work: an SVG element made in code, or path data. */
const DRAWN = /createElementNS\(|"d":|setAttribute\("d"|<svg\b|<path\b/g;
/** Where icons are allowed to be drawn, and what is not an icon at all. */
const SKIP = /\/i18n\/|view\.gen\.ts$|search-index\.gen\.ts$|\/island\/icons\.ts$|\/brands\.ts$|\/character\/|\/usage-bands\.ts$|\/session-chart\.ts$|\/perch-art\.ts$/;

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

/** Every string and template literal of a file, where a glyph would reach the screen. */
const literals = (code) => code.match(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`|'(?:[^'\\\n]|\\.)*'/g) ?? [];

const now = {};
for (const file of walk(src).filter((f) => f.endsWith(".ts"))) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  if (SKIP.test(`/${rel}`)) continue;
  // Comments are not the screen: drop line and block comments before reading literals.
  const code = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const glyphs = literals(code).reduce((n, s) => n + (s.match(GLYPH)?.length ?? 0), 0);
  const drawn = (code.match(DRAWN) ?? []).length;
  if (glyphs || drawn) now[rel] = { glyphs, drawn };
}

const sum = (o, k) => Object.values(o).reduce((n, v) => n + v[k], 0);
if (process.argv.includes("--write")) {
  fs.writeFileSync(baselineFile, `${JSON.stringify(now, null, 1)}\n`);
  console.log(`check-icons: baseline written (${sum(now, "glyphs")} glyphs, ${sum(now, "drawn")} drawn, ${Object.keys(now).length} files)`);
  process.exit(0);
}

const base = fs.existsSync(baselineFile) ? JSON.parse(fs.readFileSync(baselineFile, "utf8")) : {};
const worse = Object.entries(now).flatMap(([file, v]) => {
  const was = base[file] ?? { glyphs: 0, drawn: 0 };
  return [
    ...(v.glyphs > was.glyphs ? [`${file}: ${v.glyphs - was.glyphs} new glyph icon(s); use icon() from ui/src/island/icons.ts`] : []),
    ...(v.drawn > was.drawn ? [`${file}: ${v.drawn - was.drawn} new hand-drawn SVG; add the Lucide drawing to icons.ts or use brandMark()`] : []),
  ];
});
if (worse.length) {
  console.error(`check-icons: one icon language (DESIGN.md, Icons)\n${worse.map((w) => `  ${w}`).join("\n")}`);
  process.exit(1);
}
const better = Object.entries(base).filter(([f, v]) => (now[f]?.glyphs ?? 0) < v.glyphs || (now[f]?.drawn ?? 0) < v.drawn);
console.log(`check-icons: ok (${sum(now, "glyphs")} glyphs and ${sum(now, "drawn")} drawn left to redraw in ${Object.keys(now).length} files${better.length ? `; ${better.length} file(s) improved, run with --write to lower the floor` : ""})`);
