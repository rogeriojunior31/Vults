// Checks the Christmas flock and writes it as a pack, outside the app: every clip the app needs, drawn
// only with what the engine draws, no body cell cut by the tile, then pack/ with a sheet per member,
// cast.json and pack.json pinning each file. The app installs it from that folder (Settings → Flock,
// Lab "Packs from a folder"); it is not built in.
//   node design/mascots/natal/export.mjs          -> design/mascots/natal/pack/
//   node design/mascots/natal/export.mjs --check  fails when pack/ is not what the sources make (CI)
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CLIPS, EXTRA, FLY } from "../warriors/v3/load.mjs";
import { flyEnds, sheets } from "../warriors/v3/export.mjs";
import { natal } from "./load.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "pack");
const ID = "natal";
const PACK = { schema: 1, id: ID, kind: "character", version: "1.0.0", title: "Christmas Flock", author: "Vults", license: "MIT" };
const fails = [];

// The same counting hook as scripts/check-warriors.mjs: a body cell drawn off the tile is reported.
const BODY = "if (x >= 0 && x < CW && y >= 0 && y < CH) out[y * CW + x] = px[i];";
const CACHED = "  if (cache.has(key)) return cache.get(key);\n";
let where = "";
const lost = new Map();
const V = natal((file, text) => {
  if (file !== "anim") return text;
  if (!text.includes(BODY) || !text.includes(CACHED)) throw new Error("natal export: render() changed in anim.js");
  return text.replace(CACHED, "").replace(BODY, `${BODY} else __lost();`);
}, { __lost: () => lost.set(where, (lost.get(where) ?? 0) + 1) });

for (const war of V.WARRIORS) {
  const set = V.clipSetOf(war);
  Object.assign(set, flyEnds(set.fly));
  for (const name of [...CLIPS, ...FLY]) if (!set[name]?.frames?.length) fails.push(`${war.name}: no ${name}`);
  for (const name of [...CLIPS, ...EXTRA, ...FLY]) for (const [i, f] of (set[name]?.frames ?? []).entries()) {
    const at = `${war.name} ${name} #${i + 1}`;
    if (!(f.ms > 0)) fails.push(`${at}: no time`);
    for (const [g] of f.fx ?? []) if (!V.GLYPHS[g]) fails.push(`${at}: mark "${g}" is not in GLYPHS`);
  }
}
if (fails.length) throw new Error(fails.join("\n"));
const { out, index } = sheets(V, (n, clip, i) => { where = `${n} ${clip} #${i + 1}`; });
for (const [at, cells] of lost) fails.push(`${at}: ${cells} body cells cut by the tile`);
for (const [id, json] of out) if (json.includes('"#ff00ff"')) fails.push(`${id}: a cell with no region`);
if (fails.length) throw new Error(fails.join("\n"));

const q = JSON.stringify;
const members = V.WARRIORS.map((w) => `    { "id": ${q(w.id)}, "look": ${q(`${ID}-${w.id}`)}, "species": ${q(V.BIRDS[w.name].id)}, "label": ${q(`${w.name} · ${w.species}`)} }`);
const cast = `{\n  "id": "${ID}",\n  "label": "Christmas Flock",\n  "icon": "${V.WARRIORS[0].id}",\n  "crowns": false,\n  "members": [\n${members.join(",\n")}\n  ]\n}\n`;
const texts = new Map([["cast.json", cast], ...[...out].map(([id, json]) => [`${id}.json`, json])]);
const files = Object.fromEntries([...texts.keys()].sort().map((n) => [n, createHash("sha256").update(texts.get(n)).digest("hex")]));
texts.set("pack.json", JSON.stringify({ ...PACK, files }, null, 2) + "\n");
if (process.argv.includes("--check")) {
  const disk = existsSync(OUT) ? readdirSync(OUT).sort() : [];
  const stale = [...texts].filter(([n, t]) => !existsSync(join(OUT, n)) || readFileSync(join(OUT, n), "utf8").replace(/\r\n/g, "\n") !== t).map(([n]) => n);
  const extra = disk.filter((n) => !texts.has(n));
  if (stale.length || extra.length) throw new Error(`natal pack: stale ${stale.join(", ") || "-"}; not made by the sources ${extra.join(", ") || "-"}; run node design/mascots/natal/export.mjs`);
  console.log(`natal pack: ok (${texts.size} files)`);
  process.exit(0);
}
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const [name, text] of texts) writeFileSync(join(OUT, name), text);
console.table(index);
console.log(`${OUT}: ${readdirSync(OUT).join(", ")}`);
