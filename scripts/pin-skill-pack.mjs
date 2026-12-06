#!/usr/bin/env node
// Pins a community skill pack to a commit: downloads every file the catalog lists for it at that
// commit, writes their SHA-256 into crates/chat/packs/catalog.json, and prints what changed, so the
// text the app will install is reviewed in the diff before it is committed.
//
//   node scripts/pin-skill-pack.mjs <pack> [commit]   # no commit: the default branch's latest
//   node scripts/pin-skill-pack.mjs --all             # every pack to its default branch's latest
//
// A new pack starts as an entry in the catalog with its id, title, author, repo, license,
// license_file, notice and skills (name, dir, files) and any 40-character commit; this fills the
// rest. Text only: SKILL.md, the .md files beside it, LICENSE and NOTICE.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const CATALOG = new URL("../crates/chat/packs/catalog.json", import.meta.url);
const MAX_FILE = 64 * 1024;
const [want, wantCommit] = process.argv.slice(2);
if (!want) {
  console.error("usage: node scripts/pin-skill-pack.mjs <pack|--all> [commit]");
  process.exit(2);
}

const catalog = JSON.parse(readFileSync(CATALOG, "utf8"));
const chosen = want === "--all" ? catalog : catalog.filter((p) => p.id === want);
if (chosen.length === 0) {
  console.error(`No pack "${want}" in the catalog. Packs: ${catalog.map((p) => p.id).join(", ")}`);
  process.exit(2);
}

async function latest(repo) {
  const r = await fetch(`https://api.github.com/repos/${repo}/commits/HEAD`, {
    headers: { accept: "application/vnd.github.sha" },
  });
  if (!r.ok) throw new Error(`${repo}: can't read its latest commit (${r.status})`);
  return (await r.text()).trim();
}

function paths(pack) {
  const all = [pack.license_file, ...(pack.notice ? [pack.notice] : [])];
  for (const skill of pack.skills) {
    all.push(`${skill.dir}/SKILL.md`);
    for (const path of Object.values(skill.files ?? {})) all.push(`${skill.dir}/${path}`);
  }
  for (const path of all) {
    const name = path.split("/").pop();
    if (path.includes("..") || path.startsWith("/") || !(name.endsWith(".md") || name === "LICENSE" || name === "NOTICE")) {
      throw new Error(`${pack.id}: not a text file a pack may bring: ${path}`);
    }
  }
  return all;
}

let changed = 0;
for (const pack of chosen) {
  const commit = want === "--all" || !wantCommit ? await latest(pack.repo) : wantCommit;
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`${pack.id}: a commit is 40 hex characters`);
  const sha256 = {};
  const report = [];
  for (const path of paths(pack)) {
    const r = await fetch(`https://raw.githubusercontent.com/${pack.repo}/${commit}/${path}`);
    if (!r.ok) throw new Error(`${pack.id}: ${path} is not at ${commit.slice(0, 7)} (${r.status})`);
    const bytes = Buffer.from(await r.arrayBuffer());
    if (bytes.length > MAX_FILE) throw new Error(`${pack.id}: ${path} is over 64 KiB`);
    sha256[path] = createHash("sha256").update(bytes).digest("hex");
    const before = pack.sha256?.[path];
    if (before !== sha256[path]) report.push(`  ${before ? "changed" : "new    "} ${path} (${bytes.length} bytes)`);
  }
  for (const path of Object.keys(pack.sha256 ?? {})) if (!(path in sha256)) report.push(`  dropped ${path}`);
  const moved = pack.commit !== commit;
  console.log(`${pack.id}: ${pack.commit?.slice(0, 7) ?? "new"} -> ${commit.slice(0, 7)}${moved || report.length ? "" : " (unchanged)"}`);
  for (const line of report) console.log(line);
  if (moved || report.length) changed++;
  pack.commit = commit;
  pack.sha256 = sha256;
}

writeFileSync(CATALOG, JSON.stringify(catalog, null, 2) + "\n");
console.log(
  changed
    ? `\nReview the text: git diff, and for each changed file https://github.com/<repo>/compare/<old>...<new>.\nThen: cargo test -p vults-chat packs -- --include-ignored`
    : "\nNothing changed.",
);
