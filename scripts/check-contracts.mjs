// Generated wire contracts (ARCH-1):
// 1. ui/src/contracts.gen.ts exists and carries the generated header from app/src/contracts.rs.
// 2. ui/src/bridge.ts has no reverse imports into ./surfaces/ or ./island/.
// 3. ui/src/bridge.ts uses AppSettings and SettingsChange from ./contracts instead of inline copies.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const genFile = path.join(root, "ui", "src", "contracts.gen.ts");
const bridgeFile = path.join(root, "ui", "src", "bridge.ts");

const errors = [];

if (!fs.existsSync(genFile)) {
  errors.push("ui/src/contracts.gen.ts is missing; run `VULTS_REGEN=1 cargo test -p vults-app contracts_ts`");
} else {
  const gen = fs.readFileSync(genFile, "utf8");
  if (!gen.startsWith("// Generated from ")) {
    errors.push("ui/src/contracts.gen.ts must start with `// Generated from `");
  }
}

const bridge = fs.readFileSync(bridgeFile, "utf8");
const reverseImport = /["']\.\/(?:surfaces|island)\//;
for (const [index, line] of bridge.split(/\r?\n/).entries()) {
  if (reverseImport.test(line)) {
    errors.push(`ui/src/bridge.ts:${index + 1}: reverse import into UI surface/island (${line.trim()})`);
  }
}

if (!/from\s+["']\.\/contracts["']/.test(bridge)) {
  errors.push("ui/src/bridge.ts must import AppSettings and SettingsChange from ./contracts");
}
if (!/invoke<AppSettings>\(["']app_settings["']\)/.test(bridge)) {
  errors.push("ui/src/bridge.ts must use AppSettings for app_settings instead of an inline object literal");
}
if (!/onSettings\(cb:\s*\(\w+:\s*SettingsChange\)\s*=>\s*void\)/.test(bridge)) {
  errors.push("ui/src/bridge.ts must use SettingsChange for onSettings");
}
if (/\{\s*questionAgents\s*:/.test(bridge)) {
  errors.push("ui/src/bridge.ts still contains an inline { questionAgents: ... } settings literal");
}

if (errors.length) {
  console.error(`check-contracts: failed\n${errors.map((e) => `  ${e}`).join("\n")}`);
  process.exit(1);
}

console.log("check-contracts: ok");
