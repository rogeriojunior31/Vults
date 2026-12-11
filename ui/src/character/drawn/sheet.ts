// A drawn character: a figure drawn whole in a design page (not built from Zeca's rig) and exported
// as a sheet, then made into a sprite set the scenes, the director and the chat use like a bird's.
// Any new character exported in this format comes in through here (docs/contributing/animations.md, "Drawn characters").
import type { Clip, Frame, SpriteSet } from "../sprites";

/** What a design page's exporter writes, one JSON per character. */
export interface DrawnSheet {
  /** Rows from the drawing's top-left down to the wire under the feet. */
  perch: number;
  /** The body, columns by rows. */
  size: [number, number];
  palette: Record<string, string>;
  parts: Record<string, string[]>;
  /** Every clip the island plays (idle, think, …, signature), plus `takeoff` and `land` when it flies its own way. */
  clips: Record<string, Clip>;
  /** The same clips resampled for little room, a bird's cells: the scenes lay the figure out in these. */
  small: { perch: number; parts: Record<string, string[]>; clips: Record<string, Clip> };
  /** The bird it flies as, drawn its own way: flight parts at a bird's cells, padded `pad` cells all round. */
  bird?: { species: string; pad: number; parts: Record<string, string[]> };
}

/** Moments the island plays on a bird that a drawn page has no clip for: its nearest drawn one. */
const NEAREST: Record<string, string[]> = { doze: ["yawn", "sleep"], wake: ["hello"], court: ["dance"], fed: ["swallow"] };

/** Flight frames' parts, by name in the director (`flyW`, `flightFrame`). */
const FLIGHT = ["glide", "glide_v", "fly_fold", "fly_up", "fly_down"];
/** Kept as drawn: the band (A) takes the agent's colour, the line (K, z) answers the ground. */
const SHARED = new Set([".", "A", "K", "z"]);

/**
 * The sheet as a sprite set, over `bird`: the flock's bird it flies as (its wingbeats, its span, the
 * marks over its head). The scenes move it in the small cells and draw the drawing as made, as large
 * as their room allows (`SpriteSet.fine`). In the air it is the sheet's own bird where it has one,
 * else `bird` itself; `takeoff` and `land` turn one into the other.
 */
export function wear(sheet: DrawnSheet, bird: SpriteSet): SpriteSet {
  const palette = { ...sheet.palette };
  const parts = { ...sheet.small.parts };
  const cell = new Map<string, string>();
  let next = 0xe000; // Private use: never one of a sheet's keys.
  const recolor = (grid: string[]) =>
    grid.map((row) =>
      [...row]
        .map((c) => {
          if (SHARED.has(c)) {
            if (c !== "." && !(c in palette)) palette[c] = bird.palette[c];
            return c;
          }
          let k = cell.get(c);
          if (!k) {
            k = String.fromCharCode(next++);
            cell.set(c, k);
            palette[k] = bird.palette[c];
          }
          return k;
        })
        .join(""),
    );
  const take = (clip: Clip | undefined) => {
    for (const f of clip?.frames ?? []) for (const [p] of f.layers) if (!parts[p] && bird.parts[p]) parts[p] = recolor(bird.parts[p]);
  };
  const own = sheet.bird;
  for (const p of FLIGHT) {
    // Its own bird's parts as drawn (its colours are the sheet's); none of the flock's beside them.
    if (own) {
      if (own.parts[p]) parts[p] = own.parts[p];
    } else if (bird.parts[p]) parts[p] = recolor(bird.parts[p]);
  }
  // The director asks for every wingbeat by name: a bird drawn without one beats with its nearest.
  if (own) {
    parts.glide ??= parts.glide_v;
    parts.fly_fold ??= parts.fly_up;
  }
  take(bird.clips.fly);
  const emotes = bird.emotes ?? {};
  for (const clip of Object.values(emotes)) take(clip);
  // The bird's frames hang from its own perch: the same rows over the wire under the figure. Its
  // own bird's parts are padded alike on every side: up by the pad, and still centred across.
  const drop = sheet.small.perch - (bird.perch ?? 20) - (own?.pad ?? 0);
  const lower = (f: Frame): Frame => ({ ...f, layers: f.layers.map(([p, x, y]) => [p, x, y + drop]) });
  const fly = { ...bird.clips.fly, frames: bird.clips.fly.frames.map(lower) };
  const full: SpriteSet = { palette: sheet.palette, parts: sheet.parts, clips: sheet.clips, perch: sheet.perch };
  const frames = new WeakMap<Frame, Frame>();
  for (const [name, clip] of Object.entries(sheet.small.clips))
    clip.frames.forEach((f, i) => {
      const ff = sheet.clips[name]?.frames[i];
      if (ff) frames.set(f, ff);
    });
  const clips: Record<string, Clip> = { ...sheet.small.clips, fly };
  for (const [moment, drawn] of Object.entries(NEAREST)) {
    const found = drawn.find((d) => clips[d]);
    if (!clips[moment] && found) clips[moment] = clips[found];
  }
  return {
    palette, parts, clips, emotes, perch: sheet.small.perch, span: bird.span,
    fine: { set: full, frames, perch: sheet.perch, pivot: sheet.size[0] / 2, per: sheet.perch / sheet.small.perch },
  };
}

/** The drawing as made, for a portrait or a preview with room; a bird is itself. */
export const fullSet = (set: SpriteSet): SpriteSet => set.fine?.set ?? set;
