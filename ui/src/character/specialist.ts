// A specialist's bird: its species wearing its look. A look id this build no longer draws (an old
// profile's) dresses nothing, so the bird still shows.
import { speciesSet } from "./flock";
import { dress } from "./looks";
import type { SpriteSet } from "./sprites";

export function specialistSpriteSet(species: string, look: string | null | undefined): { set: SpriteSet } {
  return { set: dress(speciesSet(species), look ?? "none") };
}
