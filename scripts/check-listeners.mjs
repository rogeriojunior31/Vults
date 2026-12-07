// Enforces that Tauri event `listen` imports are centralized in ui/src/watch.ts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const src = path.join(root, "ui", "src");
const watchFile = "ui/src/watch.ts";
const baselineFile = path.join(here, "listeners-baseline.json");

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
  );

const stripComments = (code) =>
  code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const hasDirectEventListenImport = (code) => {
  const staticImports =
    code.match(/import\s+[\s\S]*?\s+from\s+["']@tauri-apps\/api\/event["']/g) ?? [];
  for (const stmt of staticImports) {
    if (/\blisten\b|\*\s+as\b/.test(stmt)) return true;
  }
  if (/import\s*\(\s*["']@tauri-apps\/api\/event["']\s*\)/.test(code)) return true;
  return false;
};

const watchAbs = path.join(root, watchFile);
if (!fs.existsSync(watchAbs)) {
  console.error(`check-listeners: missing ${watchFile}`);
  process.exit(1);
}
const watchSource = stripComments(fs.readFileSync(watchAbs, "utf8"));
for (const required of ["watchWith", "onEvent", "watchSnapshot", "watchSequenced"]) {
  if (!new RegExp(`\\bexport\\s+(?:function|const)\\s+${required}\\b`).test(watchSource)) {
    console.error(`check-listeners: ${watchFile} must export ${required}`);
    process.exit(1);
  }
}

const offenders = [];
for (const file of walk(src).filter((f) => /\.(ts|tsx|js|mjs)$/.test(f))) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  if (rel === watchFile) continue;
  const code = stripComments(fs.readFileSync(file, "utf8"));
  if (hasDirectEventListenImport(code)) {
    offenders.push(rel);
  }
}

const baseline = fs.existsSync(baselineFile)
  ? JSON.parse(fs.readFileSync(baselineFile, "utf8"))
  : [];
const allowed = new Set(Array.isArray(baseline) ? baseline : []);
const unexpected = offenders.filter((rel) => !allowed.has(rel));

if (unexpected.length > 0) {
  console.error(
    `check-listeners: direct @tauri-apps/api/event listen import(s) found outside ${watchFile}:\n` +
      unexpected.map((f) => `  ${f}`).join("\n"),
  );
  process.exit(1);
}

console.log(
  `check-listeners: ok (all @tauri-apps/api/event listeners centralized in ${watchFile}; ${offenders.length} baseline exception(s))`,
);
