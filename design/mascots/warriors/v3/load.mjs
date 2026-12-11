// The Vults Warriors' sources, run as the published page runs them, for the tools that read them:
// export.mjs (the app's sheets) and scripts/check-warriors.mjs (their checks). One place builds a
// warrior's clip set, so the two never disagree on what a clip is.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const SHEETS = join(HERE, "../../../../ui/src/character/casts/warriors");

// The clip names, shared with the app's tests (crates/core/src/cast_tests.rs).
const LISTS = JSON.parse(readFileSync(join(HERE, "../../../../ui/src/character/drawn/clips.json"), "utf8"));
/** Every clip a warrior's sheet must have, in the order the sheets are written (a re-export of
 *  unchanged art is byte-identical): the island's clips, the scenes it falls back for, the attack. */
export const CLIPS = [...LISTS.required.filter((c) => c !== "signature"), ...LISTS.scenes, "signature"];
/** The later clips, exported when a warrior has them (director.ts, NEAREST_STEP, plays the nearest). */
export const EXTRA = LISTS.extra;
export const FLY = LISTS.fly;
export const LOOP = new Set(LISTS.loop);

/** The source files in the page's order (build.sh), without their extension. */
export const FILES = readFileSync(join(HERE, "build.sh"), "utf8").match(/core\.js[^>]*?page\.html/)[0].split(" ").filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3));

/** Runs the sources in a fresh context. `patch(file, text)` may rewrite a file's text first (a check
 *  that counts what the page drops); it must say so by throwing when its anchor is gone. */
export function load(patch = (_, text) => text, extra = {}) {
  const src = FILES.map((f) => patch(f, readFileSync(join(HERE, `${f}.js`), "utf8"))).join("\n");
  const ctx = vm.createContext({ Math, JSON, console, performance: { now: () => 0 }, ...extra });
  vm.runInContext(`${src}\nglobalThis.__v = { AW, WARRIORS, ACTIONS, RUN, DONE, IDLE, SLEEP, APPROVAL, SEARCH, FAIL, HELLO, UNIQUE, ANIM, BIRDS, FLOCK, WEAPONS, GLYPHS, bird, FLY_DX, clips, runFrames, render, useSize, weaponCheck, get CH() { return CH; }, get M() { return M; }, PADX };`, ctx);
  return ctx.__v;
}

/** A warrior's id (the look id is `warrior-<id>`): the last word of his name. */
export const idOf = (name) => name.split(" ").at(-1).toLowerCase();

/** Every clip of a warrior as the page has it: the generic poses, then his own over them. */
export function clipSet(V, war) {
  const n = war.name;
  return {
    // The attack reaches past the figure: the wide tile the page shows it in.
    signature: { cw: Math.round(V.AW * (war.k ?? 1)), frames: V.ACTIONS[n] }, run: { frames: V.runFrames(V.RUN[n]) }, done: { frames: V.DONE[n] },
    ...V.clips(V.ANIM[n]), idle: { frames: V.IDLE[n] }, sleep: { frames: V.SLEEP[n] }, approval: { frames: V.APPROVAL[n] },
    search: { frames: V.SEARCH[n] }, fail: { frames: V.FAIL[n] }, hello: { frames: V.HELLO[n] }, ...(V.UNIQUE[n] ?? {}),
  };
}
