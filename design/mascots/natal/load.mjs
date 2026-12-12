// The Christmas flock's sources run on the Warriors' engine: the engine's files in the page's order,
// with this flock's in place of the Warriors' own (they stay out: this pack is not theirs).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const HERE = dirname(fileURLToPath(import.meta.url));
const ENGINE = join(HERE, "../warriors/v3");
/** The engine: what every warrior is drawn with, none of the Warriors themselves. */
const SHARED = ["core", "anim", "weapons", "actions", "moves", "idles", "flock", "transform"];
/** This flock: the bodies, then each one's clips; the engine's finish.js last, as for the Warriors. */
export const OWN = ["bodies", "clips"];

/** `patch(file, text)` and `extra` as the Warriors' load(): a check may rewrite the engine's text to count. */
export function natal(patch = (_, text) => text, extra = {}) {
  // core.js holds Era I and II's bodies too: they are dropped once it has run, so only this flock stays.
  const read = (dir, f) => patch(f, readFileSync(join(dir, `${f}.js`), "utf8"));
  const src = [
    ...SHARED.map((f) => read(ENGINE, f) + (f === "core" ? "\nWARRIORS.length = 0;" : "")),
    // cleric.js, the first Warrior's clips, is where the shared clip table starts.
    "const UNIQUE = {};",
    ...OWN.map((f) => read(HERE, f)),
    read(ENGINE, "finish"),
  ].join("\n");
  const ctx = vm.createContext({ Math, JSON, console, performance: { now: () => 0 }, ...extra });
  vm.runInContext(`${src}\nglobalThis.__v = { AW, clipSetOf, WARRIORS, ACTIONS, RUN, DONE, IDLE, SLEEP, APPROVAL, SEARCH, FAIL, HELLO, UNIQUE, ANIM, BIRDS, FLOCK, WEAPONS, GLYPHS, bird, FLY_DX, clips, runFrames, render, useSize, weaponCheck, get CH() { return CH; }, get M() { return M; }, PADX };`, ctx);
  return ctx.__v;
}
