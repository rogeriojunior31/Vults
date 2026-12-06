// Vults Warriors: pixel-art specialist avatars rendered on the same SpriteSet engine
// as Zeca (`ui/src/character/sprites.ts`). Each warrior maps to a real vulture species and can
// be chosen as a specialist's look (editable by the user at any time).
import data from "./warriors.json";
import type { Clip, SpriteSet } from "../sprites";
import { ZECA } from "../zeca";
import { speciesSet } from "../flock";
import { dress } from "../looks";
import { tk } from "../../i18n";

export interface WarriorEntry {
  /** Stored in profile `look` (e.g. `"warrior-knight"`). */
  lookId: string;
  id: string;
  label: string;
  species: string;
  defaultRole: string;
  /** Drawn cell for cell like a bird: standing, a little taller than Zeca. */
  set: SpriteSet;
}

interface RawWarrior extends SpriteSet {
  id: string;
  name: string;
  species: string;
  speciesName: string;
  defaultRole: string;
}

const RAW = (data as unknown as { warriors: Record<string, RawWarrior> }).warriors;

/** The middle of a set's resting pose, in cells: where its ink is, not its parts' boxes. */
function middle(set: SpriteSet): number {
  let left = Infinity, right = -Infinity;
  for (const [part, x] of set.clips.idle.frames[0].layers)
    for (const row of set.parts[part] ?? [])
      for (let c = 0; c < row.length; c++)
        if (row[c] !== "." && set.palette[row[c]]) { left = Math.min(left, x + c); right = Math.max(right, x + c); }
  return (left + right) / 2;
}

/** The sheets carry a wide margin on the left: shifted so the figure stands where a bird perches,
 *  every place that draws a bird (the wire, a portrait, a face) needs no case of its own. */
function centred(raw: RawWarrior): SpriteSet {
  const by = Math.round(middle(raw) - middle(ZECA));
  const shift = (clips: Record<string, Clip>) =>
    Object.fromEntries(Object.entries(clips).map(([k, c]) => [k, { ...c, frames: c.frames.map((f) => ({ ...f, layers: f.layers.map(([p, x, y]): [string, number, number] => [p, x - by, y]) })) }]));
  // The marks over the head are placed by the scene from the head's part: they stay as drawn.
  return { ...raw, clips: shift(raw.clips) };
}

const META: ReadonlyArray<{ id: string; label: string }> = [
  { id: "knight", label: tk("Knight · Black vulture") },
  { id: "pyromancer", label: tk("Pyromancer · Bearded vulture") },
  { id: "hunter", label: tk("Hunter · Turkey vulture") },
  { id: "cleric", label: tk("Cleric · King vulture") },
  { id: "barbarian", label: tk("Barbarian · Andean condor") },
  { id: "sorcerer", label: tk("Sorcerer · Egyptian vulture") },
  { id: "assassin", label: tk("Assassin · Lappet vulture") },
  { id: "vanguard", label: tk("Vanguard · Griffon vulture") },
];

export const WARRIORS: readonly WarriorEntry[] = META.flatMap(({ id, label }) => {
  const raw = RAW[id];
  if (!raw) return [];
  return [
    {
      lookId: `warrior-${id}`,
      id,
      label,
      species: raw.species,
      defaultRole: raw.defaultRole,
      set: centred(raw),
    },
  ];
});

const BY_LOOK = new Map<string, WarriorEntry>(WARRIORS.map((w) => [w.lookId, w]));

export function isWarriorLook(look: string | null | undefined): boolean {
  return !!look && BY_LOOK.has(look);
}

export function warriorEntry(look: string | null | undefined): WarriorEntry | null {
  return look ? (BY_LOOK.get(look) ?? null) : null;
}

/** Resolves a specialist's rendered SpriteSet: a v4 Warrior when selected, or its dressed bird species. */
export function specialistSpriteSet(species: string, look: string | null | undefined): {
  set: SpriteSet;
  warrior: WarriorEntry | null;
} {
  const w = warriorEntry(look);
  if (w) return { set: w.set, warrior: w };
  return { set: dress(speciesSet(species), look ?? "none"), warrior: null };
}
