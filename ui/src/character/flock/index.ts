// A species' sprite set, built once from Zeca's on first use. Zeca's data stays the one source:
// design/mascots/zeca/zeca.py draws him, and every species is a set of transforms over his rig.
import type { Frame, SpriteSet } from "../sprites";
import { ZECA } from "../zeca";
import {
  BODIES,
  TALL,
  bigHead,
  brow,
  moltParts,
  frontFace,
  neck,
  spreadPose,
  stretchSize,
  tuckSleep,
  wingSize,
  resize,
  tallBody,
  tallLegs,
  vParts,
  type Rig,
} from "./rig";
import { SPECIES, sizeOf, type Species } from "./species";
import { moments } from "./moments";

export { SPECIES } from "./species";
export type { Rig } from "./rig";

const built = new Map<string, Rig>();

export function species(id: string): Species {
  return SPECIES.find((s) => s.id === id) ?? SPECIES[0];
}

/** The sprite set of a species (Zeca's black vulture for an unknown id). */
export function speciesSet(id: string): Rig {
  const s = species(id);
  let set = built.get(s.id);
  if (set) return set;
  set = { ...(JSON.parse(JSON.stringify(ZECA)) as typeof ZECA), perch: 20, span: (s.span[0] + s.span[1]) / 2 };
  // A species draws its skin on the bare heads; the brow goes on after it (brow()).
  for (const [n, g] of Object.entries(ZECA.bare)) {
    set.parts[n] = [...g];
    set.parts[`${n}:blink`] = g.map((r) => r.replace(/[Ee]/g, "w"));
  }
  Object.assign(set.palette, s.palette);
  if (s.palette.b && !s.palette.i) set.palette.i = toward(s.palette.b, 255, 0.3);
  if (s.palette.b && !s.palette.d) set.palette.d = toward(s.palette.b, 0, shade(s.palette.b));
  // The brow ridge is the bare skin a shade darker, whatever the skin's color.
  if (s.palette.H && !s.palette.y) set.palette.y = toward(s.palette.H, 0, 0.42);
  // The hand's feather tips: pale only where the real bird's are.
  [set.palette.j, set.palette.z] = s.paleHand ? [set.palette.W, set.palette.v] : ["#2a282e", "#141317"];
  if (s.tall) tallBody(set);
  s.build?.(set);
  shoulderFlick(set);
  set.clips.signature = s.signature.clip(set);
  // A species whose bare skin flushes red when agitated (its signature drew the red heads: the
  // condors, the hooded vulture) flushes in a threat too.
  if (set.parts.head_hissR) {
    set.clips.threat = {
      ...set.clips.threat,
      frames: set.clips.threat.frames.map((f) => ({
        ...f,
        layers: f.layers.map(([p, x, y]) => {
          const [base, blink] = p.split(":");
          const red = `${base}R${blink ? `:${blink}` : ""}`;
          return [base.startsWith("head") && set.parts[red] ? red : p, x, y];
        }),
      })),
    };
  }
  let size = sizeOf(s);
  spreadPose(set, 20 + (size.rows ?? 0), { panel: s.panel });
  // The tall body already carries TALL rows of the height.
  if (s.tall) {
    tallLegs(set);
    size = { ...size, rows: (size.rows ?? 0) - TALL };
  }
  if (s.neck) neck(set, ...s.neck);
  resize(set, size);
  darkRim(set);
  if (s.v) vParts(set, ...s.v);
  brow(set);
  frontFace(set);
  bigHead(set);
  wingSize(set);
  moltParts(set);
  stretchSize(set);
  tuckSleep(set);
  // A finished bird celebrates, then does its own thing before it rests: the signature follows
  // the done clip. Signatures that happen in the air stay out of a perched clip.
  if (perchedSignature(set)) {
    const done = set.clips.done.frames;
    set.clips.done = { loop: false, frames: [...done, ...set.clips.signature.frames, done[done.length - 1]] };
  }
  // Built last, from the finished frames: dozing off, waking up, courtship, a full crop.
  moments(set, s.id);
  // Sunning at dawn is its own clip (zeca.py `sun`: side-on, one wing half raised), never the
  // frontal spread of `approval`: an idle bird warming up must not read as one that needs you.
  built.set(s.id, set);
  return set;
}

/** A body too dark to keep its outline on the island's near-black (the California condor, the
 *  red-headed vulture, the white-rumped): its outer edge is drawn a few shades lighter than the
 *  body instead of black, so the belly and tail do not melt into the background. Lighter birds
 *  keep their black outline. */
function darkRim(set: Rig): void {
  const body = set.palette.b;
  if (!body || luma(body) >= DARK_BODY) return;
  set.palette.O = toward(body, 255, 0.2);
  for (const p of BODIES) {
    const g = set.parts[p];
    if (!g) continue;
    const at = (x: number, y: number) => g[y]?.[x] ?? ".";
    set.parts[p] = g.map((r, y) =>
      [...r].map((c, x) => (c === "K" && [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].includes(".") ? "O" : c)).join(""),
    );
  }
}
/** Below this luminance a body's black outline is lost on the island. */
const DARK_BODY = 0.17;
function luma(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The shoulder's wing-flick, a small piece drawn in Zeca's feathers, takes the species' own: each
 *  cell inside its outline is the body's cell under it where the clips lay it (two rows down,
 *  three across), so a griffon flicks a beige shoulder and a king vulture a white one. */
function shoulderFlick(set: Rig): void {
  const flick = set.parts.wing_flick, body = set.parts.body;
  if (!flick || !body) return;
  set.parts.wing_flick = flick.map((r, j) =>
    [...r].map((c, i) => {
      if (c === "." || c === "K") return c;
      const under = body[2 + j]?.[3 + i];
      return under && under !== "." && under !== "K" ? under : c;
    }).join(""),
  );
}

// The lit edge and the wing's shadow come from the body's color: a species without them would
// draw Zeca's grey on a brown bird.
function toward(hex: string, target: number, t: number): string {
  const channel = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + target * t);
  return "#" + [1, 3, 5].map((i) => channel(i).toString(16).padStart(2, "0")).join("");
}
// How far toward black the shadow goes, by the body's luminance: about 0.43 on a black bird and
// 0.21 on a white one, where a mid-grey diagonal across the back read as a stripe, not a fold.
function shade(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.18 + 0.28 * (1 - (0.2126 * r + 0.7152 * g + 0.0722 * b));
}

const onPerch = new WeakMap<SpriteSet, boolean>();
/** Whether a set's signature stays on the perch from start to end, so it can play there. */
export function perchedSignature(set: SpriteSet): boolean {
  let on = onPerch.get(set);
  if (on === undefined) {
    const frames = set.clips.signature?.frames ?? [];
    // On the perch: the folded body, or the sunning pose (wings spread, facing you).
    const perched = (f: Frame) => f.layers.some(([p]) => p.startsWith("body") || p.startsWith("sunning"));
    onPerch.set(set, (on = frames.length > 0 && frames.every(perched)));
  }
  return on;
}
