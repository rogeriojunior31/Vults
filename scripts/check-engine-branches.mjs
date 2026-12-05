// ARCH-6: the UI asks what an engine can do (capabilities.gen.ts) or what it is called (engines.ts)
// instead of comparing a provider to "claude". What is left are facts only one engine has (its
// ExitPlanMode tool, its skills, its hooks, its usage source), recorded in
// scripts/engine-branches-baseline.json. A file may only go down; `--write` records the new floor
// after one got better, never to let a new branch in.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const src = path.join(root, "ui", "src");
const baselineFile = path.join(here, "engine-branches-baseline.json");
/** A comparison with the literal "claude", either way round. */
const BRANCH = /[=!]==\s*"claude"|"claude"\s*[=!]==/g;
/** Generated files and the engine table itself. */
const SKIP = /\.gen\.ts$|\/engines\.ts$|\/i18n\//;

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

const now = {};
for (const file of walk(src).filter((f) => f.endsWith(".ts"))) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  if (SKIP.test(`/${rel}`)) continue;
  const code = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const n = (code.match(BRANCH) ?? []).length;
  if (n) now[rel] = n;
}
const total = Object.values(now).reduce((a, b) => a + b, 0);

if (process.argv.includes("--write")) {
  fs.writeFileSync(baselineFile, `${JSON.stringify(now, null, 2)}\n`);
  console.log(`check-engine-branches: baseline written (${total} branches)`);
  process.exit(0);
}
const base = JSON.parse(fs.readFileSync(baselineFile, "utf8"));
const grew = Object.entries(now).filter(([f, n]) => n > (base[f] ?? 0));
if (grew.length) {
  for (const [f, n] of grew) console.error(`check-engine-branches: ${f} compares a provider to "claude" ${n} times (floor ${base[f] ?? 0}). Ask capabilities.gen.ts or engines.ts instead.`);
  process.exit(1);
}
const shrank = Object.keys(base).filter((f) => (now[f] ?? 0) < base[f]).length;
console.log(`check-engine-branches: ok (${total} branches${shrank ? `; ${shrank} file(s) shrank, run --write to lower the floor` : ""})`);
