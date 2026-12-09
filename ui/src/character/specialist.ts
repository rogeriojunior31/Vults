// A specialist's figure: its species wearing its look, or the drawn character its look names. It does
// not follow Settings → Type: the specialist's own Type in its editor decides (`casts/index.ts`).
import { figureSet } from "./casts";
import type { SpriteSet } from "./sprites";

export function specialistSpriteSet(species: string, look: string | null | undefined): { set: SpriteSet } {
  return { set: figureSet(species, look, false) };
}
