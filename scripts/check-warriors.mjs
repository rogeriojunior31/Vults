// The Vults Warriors' checks, run headless over the page's own sources (design/mascots/warriors/v3):
// every clip the app needs is there, every frame has a time, every effect and mark is one the page
// knows how to draw, no cell is left without its colour, a warrior never leaves his tile, his weapon is
// the same in every frame, and the sheets in ui/src/character/casts/warriors are what the sources make
// now (byte for byte, so an export is deterministic and nobody forgot to run it).
//   node scripts/check-warriors.mjs            the checks
//   node scripts/check-warriors.mjs --write    also re-exports the sheets that are stale
//   node scripts/check-warriors.mjs --shrink   drops the fixed frames from the baseline
// Frames cut by the tile or with a changed weapon that predate this check are listed in
// scripts/warriors-baseline.json: they are art to fix, not to copy. A new one fails; a fixed one must
// leave the list (--shrink), so it only gets shorter.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { HERE, SHEETS, CLIPS, EXTRA, FLY, load, clipSet } from "../design/mascots/warriors/v3/load.mjs";
import { sheets, flyEnds } from "../design/mascots/warriors/v3/export.mjs";

const write = process.argv.includes("--write"), shrink = process.argv.includes("--shrink");
const fails = [];
const fail = (msg) => fails.push(msg);
const BASELINE = join(import.meta.dirname, "warriors-baseline.json");
const known = new Set(JSON.parse(readFileSync(BASELINE, "utf8")).known);
const seenKnown = new Set();
// A problem the baseline already lists is counted, not failed.
const art = (key, detail) => (known.has(key) ? seenKnown.add(key) : fail(`${key}: ${detail}`));

// What the page can draw: the kinds its drawGear and drawVfx know, read from their own source.
const actions = readFileSync(join(HERE, "actions.js"), "utf8");
const kindsIn = (fn) => {
  const body = actions.slice(actions.indexOf(`function ${fn}(`), actions.indexOf("\n}\n", actions.indexOf(`function ${fn}(`)));
  return new Set([...body.matchAll(/kind === "(\w+)"/g)].map((m) => m[1]));
};
const GEAR = kindsIn("drawGear"), VFX = kindsIn("drawVfx");
if (!GEAR.size || !VFX.size) throw new Error("check-warriors: drawGear/drawVfx kinds not found in actions.js");

// A body cell drawn outside the tile is dropped by render() without a word: count them here. The
// anchor is render()'s one placement of the body; the check fails loudly if it ever changes.
const BODY = "if (x >= 0 && x < CW && y >= 0 && y < CH) out[y * CW + x] = px[i];";
const patch = (file, text) => {
  if (file !== "anim") return text;
  if (!text.includes(BODY)) throw new Error("check-warriors: render()'s body placement changed in anim.js");
  return text.replace(BODY, `${BODY} else __lost();`);
};
let where = "", lost = new Map();
const V = load(patch, { __lost: () => lost.set(where, (lost.get(where) ?? 0) + 1) });

for (const war of V.WARRIORS) {
  const n = war.name, set = clipSet(V, war);
  Object.assign(set, flyEnds(set.fly));
  // Every clip the app needs, with frames that each last a while.
  for (const name of [...CLIPS, ...FLY]) if (!set[name]?.frames?.length) fail(`${n}: no ${name}`);
  for (const name of [...CLIPS, ...EXTRA, ...FLY]) {
    for (const [i, f] of (set[name]?.frames ?? []).entries()) {
      const at = `${n} ${name} #${i + 1}`;
      if (!(f.ms > 0)) fail(`${at}: no time (ms ${f.ms})`);
      for (const it of f.vfx ?? []) if (!VFX.has(it[0])) fail(`${at}: vfx "${it[0]}" is not one drawVfx draws`);
      for (const it of f.under ?? []) if (!VFX.has(it[0])) fail(`${at}: under "${it[0]}" is not one drawVfx draws`);
      for (const it of f.draw ?? []) if (!GEAR.has(it[0])) fail(`${at}: draw "${it[0]}" is not one drawGear draws`);
      for (const [glyph] of f.fx ?? []) if (!V.GLYPHS[glyph]) fail(`${at}: mark "${glyph}" is not in GLYPHS`);
    }
  }
  // His weapon, the same size and colours in every frame that shows it (weapons.js, weaponCheck).
  if (V.WEAPONS[n]) {
    const r = V.weaponCheck(war, set);
    for (const why of r.fails) {
      const [frame, detail] = why.split(": ");
      art(`${n} ${frame}: weapon`, `the ${r.weapon} changes (${detail})`);
    }
  }
}

// The sheets, rendered as the app gets them: a cell with no colour, a body cut by the tile's edge,
// and a sheet on disk that is not what the sources make now.
const { out } = sheets(V, (n, clip, i) => { where = `${n} ${clip} #${i + 1}`; });
for (const [where, cells] of lost) art(`${where}: cut by the tile`, `${cells} body cells fall outside it`);
for (const [id, json] of out) {
  if (json.includes('"#ff00ff"')) fail(`${id}: a cell with no region (drawn #ff00ff)`);
  const file = join(SHEETS, `${id}.json`);
  const disk = existsSync(file) ? readFileSync(file, "utf8").replace(/\r\n/g, "\n") : null;
  if (disk === json) continue;
  if (write) writeFileSync(file, json);
  else fail(`${id}.json: ${disk === null ? "missing" : "stale"}; run node design/mascots/warriors/v3/export.mjs`);
}

const fixed = [...known].filter((k) => !seenKnown.has(k));
if (fixed.length && shrink) writeFileSync(BASELINE, JSON.stringify({ known: [...known].filter((k) => seenKnown.has(k)) }, null, 2) + "\n");
else if (fixed.length) fail(`fixed, so no longer in the baseline (run with --shrink): ${fixed.join("; ")}`);
if (fails.length) {
  console.error(`check-warriors: ${fails.length} problem(s)\n  ${fails.join("\n  ")}`);
  process.exitCode = 1;
} else {
  console.log(`check-warriors: ok (${out.size} warriors; ${seenKnown.size} known frames to fix in scripts/warriors-baseline.json)`);
}
