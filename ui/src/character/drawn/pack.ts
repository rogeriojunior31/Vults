// A pack of drawn characters (the Vults Warriors are one): who is in it, each one's sheet loaded on
// first use, and the sprite set it makes, built once. A page draws the bird in the meantime and
// draws again when told the sheet is in.
import { speciesSet } from "../flock";
import type { SpriteSet } from "../sprites";
import { wear, type DrawnSheet } from "./sheet";

export interface Member {
  id: string;
  /** Stored in a profile's or Zeca's `look`. */
  lookId: string;
  /** The flock's species it stands for. */
  species: string;
  label: string;
}

export interface Pack<M extends Member> {
  members: readonly M[];
  byLook(look: string | null | undefined): M | undefined;
  bySpecies(species: string): M | undefined;
  /** Its sprite set once its sheet is in; else null, and the sheet is on its way. */
  set(member: M): SpriteSet | null;
  /** Resolves once its sheet is in. */
  ready(member: M): Promise<void>;
  /** Called each time a sheet arrives; returns the way to stop. */
  onReady(fn: () => void): () => void;
}

/** `loaders`: each member's sheet by `./<id>.json` (casts/index.ts asks the app for it). */
export function drawnPack<M extends Member>(members: readonly M[], loaders: Record<string, () => Promise<DrawnSheet>>): Pack<M> {
  const looks = new Map(members.map((m) => [m.lookId, m]));
  const species = new Map(members.map((m) => [m.species, m]));
  const sets = new Map<string, SpriteSet>();
  const loading = new Map<string, Promise<void>>();
  const waiting = new Set<() => void>();
  const load = (m: M): Promise<void> => {
    let p = loading.get(m.id);
    if (p) return p;
    const loader = loaders[`./${m.id}.json`];
    if (!loader) return Promise.resolve();
    p = loader().then(
      (sheet) => {
        // In the air it is its own bird: the flock's of its species lends the wingbeats.
        sets.set(m.id, wear(sheet, speciesSet(sheet.bird?.species ?? m.species)));
        for (const fn of [...waiting]) fn();
      },
      // Refused or unreadable: the bird stays for this run. Trying again would ask on every frame.
      (e) => console.warn(`${m.id}: its sheet did not load`, e),
    );
    loading.set(m.id, p);
    return p;
  };
  return {
    members,
    byLook: (look) => (look ? looks.get(look) : undefined),
    bySpecies: (id) => species.get(id),
    set: (m) => sets.get(m.id) ?? (void load(m), null),
    ready: (m) => (sets.has(m.id) ? Promise.resolve() : load(m)),
    onReady: (fn) => (waiting.add(fn), () => void waiting.delete(fn)),
  };
}
