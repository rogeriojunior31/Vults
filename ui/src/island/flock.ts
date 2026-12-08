// Which species each bird is. The core picks every session's (`SessionView.species`: its project's
// breed from the pool the user chose, or its own draw before a folder is known; the king vulture by
// role). Zeca
// keeps the species the user picked for him in the settings, and wears the look of the day. He is
// never a session's bird: a session keeps its own even in front, so the flock never trades birds.
import type { SessionView } from "../bridge";
import { sessionKey } from "../session-key";
import { figureFor, figureSet } from "../character/casts";
import { ZECA } from "../character/zeca";
import { specialistSpriteSet } from "../character/specialist";
import type { SpriteSet } from "../character/sprites";

let zeca = "atratus";
export const zecaSpecies = (): string => zeca;
/** The species picked for Zeca (the settings, at start and on every change). */
export function setZecaSpecies(id: string): void {
  zeca = id;
}

let on = true;
/** Zeca on or off (Settings → Flock; ADR 0005). Off, there is no chat and an empty wire stays
 *  empty. */
export function setZeca(shown: boolean): void {
  on = shown;
}
export const zecaShown = (): boolean => on;

let look: string | null = null;
/** What Zeca wears (the view's `look`: the core picks it by the date and the settings). */
export function setZecaLook(id: string | null): void {
  look = id;
}
export const zecaLook = (): string | null => look;

const key = sessionKey;
/** FNV-1a: a session id to a stable number (its place in the thermal). */
export function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** 0.88 to 1.12, the same for a key every time: long waits that differ from bird to bird. */
export const jitter = (key: string): number => 0.88 + (hash(key) % 25) / 100;

let assigned = new Map<string, { species: string; look: string | null; specialist: boolean }>();

/** Every session's species for this render, and a specialist's run its profile's look. */
export function assignSpecies(shown: SessionView[]): void {
  assigned = new Map(shown.map((s) => [key(s), { species: s.species, look: s.specialist?.look ?? null, specialist: !!s.specialist }]));
}

/** Under a drawn Type the view's look is `auto` while Zeca follows it; any other look is his own
 *  (`none`: his feathers), as Settings → Zeca → Type picked. */
const follows = (): boolean => look === "auto";
/** Zeca's own sprite set: the chat and the empty wire (a drawn character when the Type or his look says so). */
export const zecaSet = (): SpriteSet => figureSet(zecaSpecies(), look, follows());
/** The sprite set of a session's bird, by its key ("agent:id"). Zeca wears a look, and a
 *  specialist's run its profile's (UX8-PROJ); every other bird none. */
export const speciesOf = (k: string): SpriteSet => {
  const bird = assigned.get(k);
  if (!bird) return figureSet(zecaSpecies(), null);
  // A specialist's run is what its profile picked; any other session follows Settings → Type.
  return bird.specialist ? specialistSpriteSet(bird.species, bird.look).set : figureSet(bird.species, null);
};

/** The face Zeca's chat shows: the drawn black vulture, or the drawn character he is (the Type or his look). */
export const zecaFace = (): SpriteSet => (figureFor(zecaSpecies(), look, follows()) ? zecaSet() : ZECA);
