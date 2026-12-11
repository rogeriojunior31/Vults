// File-size ratchet for source files: new files stay at or under 800 lines, and existing
// monoliths listed in scripts/file-size-baseline.json can only shrink (or drop off the list once
// <= 800 lines). `node scripts/check-file-size.mjs --write` lowers ceilings after a file shrinks
// and refuses to raise any existing ceiling unless `--allow-grow` is passed explicitly.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const baselineFile = path.join(here, "file-size-baseline.json");

const MAX_NEW_FILE_LINES = 800;
const ROOTS = ["app/src", "crates", "ui/src", "design"];
const EXTENSIONS = new Set([".rs", ".ts", ".css"]);
// The sprite sources are code too: the warriors' scripts and Zeca's generator (generated pages are not).
const DESIGN_EXTENSIONS = new Set([".js", ".mjs", ".py"]);
const SKIP_DIRS = new Set(["node_modules", "target", ".git", "dist"]);
const SKIP_FILE = /(?:^|\/)(?:ui\/src\/i18n\/|crates\/core\/src\/i18n\.rs$|ui\/src\/brand\.ts$|ui\/src\/character\/sprites\/|crates\/(?:evals|spike)\/(?:cases|fixtures|tests)\/)|\.gen\.ts$/;

const walk = (dir) => {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return SKIP_DIRS.has(entry.name) ? [] : walk(path.join(dir, entry.name));
    }
    return [path.join(dir, entry.name)];
  });
};

const countLines = (file) => {
  const content = fs.readFileSync(file, "utf8");
  if (content.length === 0) return 0;
  return content.replace(/\r?\n$/, "").split(/\r?\n/).length;
};

const now = {};
for (const relRoot of ROOTS) {
  for (const file of walk(path.join(root, relRoot))) {
    if (!(relRoot === "design" ? DESIGN_EXTENSIONS : EXTENSIONS).has(path.extname(file))) continue;
    const rel = path.relative(root, file).split(path.sep).join("/");
    if (SKIP_FILE.test(rel)) continue;
    const lines = countLines(file);
    if (lines > MAX_NEW_FILE_LINES) now[rel] = lines;
  }
}

const hasBaseline = fs.existsSync(baselineFile);
const base = hasBaseline ? JSON.parse(fs.readFileSync(baselineFile, "utf8")) : {};
const allowGrow = process.argv.includes("--allow-grow");

const violations = Object.entries(now).flatMap(([file, lines]) => {
  const ceiling = base[file];
  if (ceiling === undefined) {
    return [`${file}: ${lines} lines exceeds ${MAX_NEW_FILE_LINES}-line limit for new/unlisted files`];
  }
  if (lines > ceiling) {
    return [`${file}: ${lines} lines exceeds baseline ceiling ${ceiling} (+${lines - ceiling})`];
  }
  return [];
});

if (process.argv.includes("--write")) {
  if (hasBaseline && !allowGrow && violations.length) {
    console.error(
      `check-file-size: refusing to raise ceilings without --allow-grow\n${violations.map((v) => `  ${v}`).join("\n")}`,
    );
    process.exit(1);
  }
  const next = {};
  for (const file of Object.keys(now).sort()) {
    const lines = now[file];
    const ceiling = base[file];
    next[file] = !hasBaseline || allowGrow ? lines : Math.min(lines, ceiling);
  }
  fs.writeFileSync(baselineFile, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`check-file-size: baseline written (${Object.keys(next).length} files > ${MAX_NEW_FILE_LINES} lines)`);
  process.exit(0);
}

if (violations.length) {
  console.error(
    `check-file-size: file-size ratchet failed (max ${MAX_NEW_FILE_LINES} lines for new files)\n${violations.map((v) => `  ${v}`).join("\n")}`,
  );
  process.exit(1);
}

const improved = Object.entries(base).filter(([file, ceiling]) => (now[file] ?? 0) < ceiling);
console.log(
  `check-file-size: ok (${Object.keys(now).length} files > ${MAX_NEW_FILE_LINES} lines${
    improved.length ? `; ${improved.length} file(s) shrank, run --write to lower the floor` : ""
  })`,
);
