// Zeca's looks (a witch hat, a Santa hat, the drips…), drawn in design/mascots/zeca/zeca.py. A look
// is baked into a copy of a set's heads and flight frames, and what hangs from the neck becomes a
// layer under the band of every perched frame, so every clip, pose swap and frame cache works
// unchanged. The core picks which one is worn (crates/core/src/looks.rs). zeca.py's dress() is
// this function's twin for the review sheet: change both together.
import type { Frame, Grid, Layer, SpriteSet } from "./sprites";
import { ZECA } from "./zeca";
import { tk } from "../i18n";

/** What hangs from the neck in one view: the strand's top-left from the band, and the pendant's from the strand. */
interface Neck {
  at: [number, number];
  strand: Grid;
  pat: [number, number] | null;
  pendant: Grid | null;
}

interface Look {
  parts: Record<string, Grid>;
  /** Pose (a head part's name, or "fly") → the look's part and its top-left on that part. */
  on: Record<string, [part: string, x: number, y: number]>;
  /** On the perched body ("side") and on the sunning pose ("front"); nothing in flight. */
  neck?: Record<"side" | "front", Neck>;
}

const LOOKS = (ZECA as SpriteSet & { looks?: Record<string, Look> }).looks ?? {};
export const LOOK_IDS = Object.keys(LOOKS);

export const HAT_IDS = [
  "witch-hat",
  "santa-hat",
  "party-hat",
  "bunny-ears",
  "west-coast",
  "fitted-cap",
  "mountain-hat",
  "headband",
  "dreads",
  "front-knot",
  "durag",
  "crown",
  "bucket-hat",
  "headphones",
] as const;

export const FACE_IDS = [
  "sunglasses",
  "shutter-shades",
  "eye-patch",
  "clock-chain",
  "chrome-chain",
] as const;

const HAT_SET = new Set<string>(HAT_IDS);
const FACE_SET = new Set<string>(FACE_IDS);

export function lookSlot(id: string): "hat" | "face" | null {
  if (HAT_SET.has(id)) return "hat";
  if (FACE_SET.has(id)) return "face";
  return null;
}

export function splitLook(id: string | null | undefined): { hat: string | null; face: string | null } {
  if (!id || id === "auto" || id === "none") return { hat: null, face: null };
  if (id.includes("+")) {
    const parts = id.split("+");
    if (parts.length !== 2) return { hat: null, face: null };
    const [a, b] = parts;
    if (HAT_SET.has(a) && FACE_SET.has(b)) return { hat: a, face: b };
    if (FACE_SET.has(a) && HAT_SET.has(b)) return { hat: b, face: a };
    return { hat: null, face: null };
  }
  const slot = lookSlot(id);
  return slot === "hat" ? { hat: id, face: null } : slot === "face" ? { hat: null, face: id } : { hat: null, face: null };
}

export function combineLooks(hat: string | null, face: string | null): string {
  const h = hat && HAT_SET.has(hat) ? hat : null;
  const f = face && FACE_SET.has(face) ? face : null;
  if (h && f) return `${h}+${f}`;
  return h ?? f ?? "none";
}

export function toggleLookSlot(current: string | null | undefined, picked: string): string {
  if (picked === "auto" || picked === "none") return picked;
  const slot = lookSlot(picked);
  if (!slot) return picked;
  const cur = splitLook(current);
  if (slot === "hat") return combineLooks(cur.hat === picked ? null : picked, cur.face);
  return combineLooks(cur.hat, cur.face === picked ? null : picked);
}

/** Resolves single or combined `"hat+face"` look ids to ordered Look objects (face first, then hat). */
function resolveLooks(id: string | null): { key: string; looks: Look[] } | null {
  if (!id || id === "auto" || id === "none") return null;
  if (!id.includes("+")) {
    const single = LOOKS[id];
    return single ? { key: id, looks: [single] } : null;
  }
  const { hat, face } = splitLook(id);
  if (!hat || !face) return null;
  const hatLook = LOOKS[hat];
  const faceLook = LOOKS[face];
  if (!hatLook || !faceLook) return null;
  // Draw face/eyes accessory first so headwear brim sits cleanly on top.
  return { key: `${hat}+${face}`, looks: [faceLook, hatLook] };
}

/** Zeca's flight frames are 37 cells wide; a bigger species' grow on both sides. */
const ZECA_FLY_W = 37;
const FLIGHT = /^(fly_fold|fly_up|fly_down|glide(_v[lr]?)?)$/;
const width = (g: Grid) => Math.max(0, ...g.map((r) => r.length));

/** The first "E" in reading order: the eye in profile, the left eye facing you on head_front.
 * No species draws an E anywhere but the eye. */
const eye = (g: Grid): [number, number] | undefined => {
  for (let y = 0; y < g.length; y++) {
    const x = g[y].indexOf("E");
    if (x >= 0) return [x, y];
  }
  return undefined;
};
/** How far `set`'s eye on `part` sits from Zeca's; none on either part means no shift. */
function eyeShift(set: SpriteSet, part: string): [number, number] {
  const a = eye(set.parts[part] ?? []), z = eye(ZECA.parts[part] ?? []);
  return a && z ? [a[0] - z[0], a[1] - z[1]] : [0, 0];
}

const dressed = new WeakMap<SpriteSet, Map<string, SpriteSet>>();

/** `set` wearing the look `id` (single or `"hat+face"`); the set itself for an unknown id or none. */
export function dress<T extends SpriteSet>(set: T, id: string | null): T {
  const resolved = resolveLooks(id);
  if (!resolved) return set;
  let byId = dressed.get(set);
  if (!byId) dressed.set(set, (byId = new Map()));
  const done = byId.get(resolved.key);
  if (done) return done as T;

  const { looks } = resolved;
  // Every head grows by the same rows (a clip swaps poses mid-way: the hat must not jump); flight
  // frames by their own. The species' eye shift counts, so a look never starts above the grid.
  const dy = (p: string) => eyeShift(set, p === "fly" ? "glide" : p)[1];
  const grow = (names: string[]) =>
    Math.max(
      0,
      ...looks.flatMap((look) =>
        names.filter((p) => p in look.on).map((p) => -(look.on[p][2] + dy(p))),
      ),
    );
  const allHeadPoses = [...new Set(looks.flatMap((look) => Object.keys(look.on).filter((p) => p !== "fly")))];
  const lift = { head: grow(allHeadPoses), fly: grow(["fly"]) };
  const parts: Record<string, Grid> = { ...set.parts };
  const shift = new Map<string, number>();
  const centring = (cols: number) => Math.floor((cols - ZECA_FLY_W) / 2);
  const glideWidth = width(set.parts.glide ?? []);

  for (const [name, grid] of Object.entries(set.parts)) {
    const fly = FLIGHT.test(name), asleep = name === "sleep_head";
    if (!fly && !asleep && !name.startsWith("head")) continue;
    const up = fly ? lift.fly : lift.head;
    const w = width(grid);
    const out = [...Array<string>(up).fill(".".repeat(w)), ...grid.map((r) => r.padEnd(w, "."))].map((r) => [...r]);

    for (const look of looks) {
      const poses = Object.keys(look.on).filter((p) => p !== "fly");
      // The sleeping head is turned back under the feathers: it wears what covers the crown (a hat, a
      // bandana, locks, headphones), never what sits on the face, hidden in the feathers.
      const sleeping = (look.on.head_back?.[2] ?? 0) < 0 ? "head_back" : undefined;
      const pose = fly
        ? (look.on.fly ? "fly" : undefined)
        : asleep
          ? sleeping
          : poses.filter((p) => name.startsWith(p)).sort((a, b) => b.length - a.length)[0];
      if (!pose) continue;
      const [part, ax, ay] = look.on[pose];
      // Compute eyeShift from the original `set` so an earlier eye layer never hides the eye anchor.
      const [ex, ey] = eyeShift(set, fly ? "glide" : pose);
      const x0 = fly ? ax + ex + centring(w) - centring(glideWidth) : Math.max(0, ax + ex);
      const wide = pose === "head_front" && width(set.parts.head_front ?? []) - width(ZECA.parts.head_front) === 2;
      const seam = (c: number) => (!wide || c <= 1 ? c : c <= 5 ? c + 1 : c + 2);
      look.parts[part].forEach((row, j) =>
        [...row].forEach((c, i) => {
          const hx = x0 + i, y = ay + ey + up + j;
          if (c === "." || hx < 0) return;
          const put = (x: number) => {
            while (out.length <= y) out.push([]);
            while (out[y].length <= x) out[y].push(".");
            out[y][x] = c;
          };
          put(seam(hx));
          if (wide && (hx === 1 || hx === 5) && (row[i + 1] ?? ".") !== ".") put(seam(hx) + 1);
        }),
      );
    }
    parts[name] = out.map((r) => r.join(""));
    shift.set(name, up);
  }
  const neckMap = looks.find((l) => l.neck)?.neck;
  // What hangs from the neck is a body layer: it moves with no head, so a pose swap needs nothing.
  for (const [view, neck] of Object.entries(neckMap ?? {})) {
    parts[`strand_${view}`] = neck.strand;
    if (neck.pendant) parts[`pendant_${view}`] = neck.pendant;
  }
  const worn = (f: Frame, clip: string): Layer[] => {
    // Grown parts sit higher by as much, so the bird stays where it was.
    const layers = f.layers.map(([p, x, y]): Layer => [p, x, y - (shift.get(p) ?? 0)]);
    const band = layers.findIndex(([p]) => p === "band");
    if (!neckMap || band < 0) return layers;
    // Hung from the band, under it (the agent's mark stays whole) and under the head, which covers
    // it when lowered. The front view on the sunning pose; flight has no band, so nothing there.
    const view = layers.some(([p]) => p.startsWith("sunning")) ? "front" : "side";
    const { at, pat, pendant } = neckMap[view];
    const [, bx, by] = layers[band];
    const [x, y] = [bx + at[0], by + at[1]];
    const chain: Layer[] = [[`strand_${view}`, x, y]];
    // The pendant lags a cell behind a forward sway; the chest holds it on the way back.
    if (pendant && pat) chain.push([`pendant_${view}`, x + pat[0] - (f.dx > 0 ? 1 : 0), y + pat[1]]);
    // Courtship (moments.ts) draws the band over the lowered head so the agent's color stays in
    // sight; the chain still goes under that head, so it never crosses the face.
    const head = layers.findIndex(([p]) => p.startsWith("head"));
    layers.splice(clip === "court" && head >= 0 && head < band ? head : band, 0, ...chain);
    return layers;
  };
  const clips = Object.fromEntries(
    Object.entries(set.clips).map(([name, clip]) => [name, { ...clip, frames: clip.frames.map((f) => ({ ...f, layers: worn(f, name) })) }]),
  );
  const out = { ...set, parts, clips } as T;
  byId.set(resolved.key, out);
  return out;
}

/** How Settings and the island's picker name and group the looks (in English, marked for `t()`) (docs/contributing/animations.md, Looks):
 *  the calendar's choice and none, the four seasonal looks, the ones worn on the head only, and
 *  the ones with something hanging from the neck. Ids are `crates/core/src/looks.rs`'s `Outfit`. */
export const LOOK_GROUPS: { title: string; looks: { value: string; label: string }[] }[] = [
  { title: tk("Calendar"), looks: [{ value: "auto", label: tk("Auto (the calendar)") }, { value: "none", label: tk("None") }] },
  {
    title: tk("Seasonal"),
    looks: [
      { value: "witch-hat", label: tk("Witch hat") },
      { value: "santa-hat", label: tk("Santa hat") },
      { value: "party-hat", label: tk("Party hat") },
      { value: "bunny-ears", label: tk("Bunny ears") },
    ],
  },
  {
    title: tk("Head"),
    looks: [
      { value: "sunglasses", label: tk("Sunglasses") },
      { value: "west-coast", label: tk("West coast bandana") },
      { value: "fitted-cap", label: tk("Fitted cap") },
      { value: "mountain-hat", label: tk("Mountain hat") },
      { value: "headband", label: tk("Headband") },
      { value: "dreads", label: tk("Dreads and grill") },
    ],
  },
  {
    title: tk("With a chain"),
    looks: [
      { value: "front-knot", label: tk("Red bandana, front knot") },
      { value: "durag", label: tk("Durag and grill") },
      { value: "crown", label: tk("Crown and chain") },
      { value: "bucket-hat", label: tk("Bucket hat and rope") },
      { value: "clock-chain", label: tk("Clock chain") },
      { value: "headphones", label: tk("Headphones") },
      { value: "shutter-shades", label: tk("Shutter shades") },
      { value: "chrome-chain", label: tk("Chrome chain") },
      { value: "eye-patch", label: tk("Eye patch and chains") },
    ],
  },
];
