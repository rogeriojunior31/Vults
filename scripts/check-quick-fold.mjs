// Two clicks on Quick's top fold it back to the island, except over its controls or while a card
// waits. No browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${root}src/island/fold-gesture.ts`, formats: ["es"] },
} });
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { foldsOnDoubleClick } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);

// An element whose ancestors are `path`, innermost first: closest() finds the first that matches.
const at = (...path) => ({ closest: selector => path.find(tag => selector.split(", ").some(s => s === tag || (s.startsWith("[role=") && tag === s))) ?? null });
assert.equal(foldsOnDoubleClick(at("div"), true, false), true, "the top's empty part folds Quick");
assert.equal(foldsOnDoubleClick(at("span", "div"), true, false), true, "so does its title or the song's name");
assert.equal(foldsOnDoubleClick(at("button", "div"), true, false), false, "a tab or a button of the top does not");
assert.equal(foldsOnDoubleClick(at("[role=tab]"), true, false), false);
assert.equal(foldsOnDoubleClick(at("div"), true, true), false, "a card that waits keeps the island open");
assert.equal(foldsOnDoubleClick(at("div"), false, false), false, "nothing to fold when it is not open");

const render = readFileSync(new URL("../ui/src/island/render.ts", import.meta.url), "utf8");
assert.match(render, /headerSlot\.addEventListener\("dblclick", \(e\) => \{\n\s+if \(!foldsOnDoubleClick\(e\.target as Element \| null, fsm\.mode === "open", fsm\.pinned\)\) return;\n\s+e\.preventDefault\(\);\n\s+foldNow\(\);/, "Quick's top folds on two clicks");
console.log("check-quick-fold: two clicks on Quick's top fold it to the island, never over its controls or while a card waits");
