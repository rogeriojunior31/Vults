/**
 * Each species' temper: how its bird spends the time nobody needs it, from what field guides say
 * of the real one. It sets when a resting bird nods off, how long it rests on the wire before it
 * soars, how slow its laps are, and how often, perched and idle, it does something of its own.
 * Data only: a species (or, later, a mod) names its temper and nothing here runs its code.
 */

export type Temper = "restless" | "timid" | "bold" | "lazy" | "regal";

export interface Behavior {
  /** Factor on the time before an idle bird nods off by day (above 1: later). */
  nap: number;
  /** Factor on its rest on the wire before it soars (above 1: longer). */
  rest: number;
  /** Factor on a soaring lap's length (above 1: slower). */
  lap: number;
  /** Bounds, in ms, of the wait for each of its first two things of its own after it starts
   *  resting: inside the core's 30 s of rest before it soars, so a resting bird is seen at them
   *  by day. */
  first: [number, number];
  /** Bounds, in ms, of the wait between two things it does on its own while idle on the wire. */
  fidget: [number, number];
  /** What it does then, in turn: a clip of its set (one it lacks is skipped), `glance` (it and its
   *  neighbor on the wire look at each other a moment) or `squabble` (it threatens the neighbor it
   *  faces, who answers as its temper says). */
  gestures: string[];
  /** When the pointer comes over it: whether it looks at you, and what it does (a clip), if anything. */
  noticed: { look: boolean; clip: string | null };
  /** When the pointer rests on it a while (petted): what it does. */
  petted: string;
  /** Taking off while another bird circles, it joins that one's thermal and trails it. */
  follows: boolean;
  /** Threatened by its neighbor on the wire: `startle`, `stare` (it turns and holds the look) or
   *  nothing. */
  answers: "startle" | "stare" | null;
}

export const TEMPERS: Record<Temper, Behavior> = {
  // Busy and social (the black vulture, the Egyptian's stone tools, the palm-nut's foraging):
  // late to sleep, quick back into the air, tight fast laps, always at something; noticed, it
  // fusses with its feathers.
  restless: { nap: 1.6, rest: 0.6, lap: 0.85, first: [4_000, 10_000], fidget: [20_000, 40_000], gestures: ["preen", "glance", "signature"], noticed: { look: true, clip: "preen" }, petted: "preen", follows: true, answers: "startle" },
  // Wary foragers that keep to themselves (the Cathartes, the hooded vulture): little display,
  // and a start when you come close.
  timid: { nap: 1, rest: 0.8, lap: 1, first: [8_000, 16_000], fidget: [45_000, 75_000], gestures: ["preen", "glance"], noticed: { look: true, clip: "startle" }, petted: "preen", follows: false, answers: "startle" },
  // The griffons' crowds, quick to squabble and show off at a carcass: noticed, they show off;
  // now and then one threatens the neighbor it faces.
  bold: { nap: 1.2, rest: 1, lap: 0.95, first: [5_000, 12_000], fidget: [35_000, 60_000], gestures: ["signature", "glance", "preen", "squabble"], noticed: { look: true, clip: "signature" }, petted: "preen", follows: true, answers: "stare" },
  // The condors wait on the perch for a thermal strong enough, then glide for hours: they doze
  // soon, rest long, and their laps are slow and wide; a pointer is beneath their notice.
  lazy: { nap: 0.5, rest: 1.8, lap: 1.35, first: [12_000, 25_000], fidget: [90_000, 150_000], gestures: ["preen"], noticed: { look: false, clip: null }, petted: "doze", follows: false, answers: null },
  // The dominant ones others give way to (the king, the cinereous, the lappet-faced): unhurried,
  // and when they move it is to be seen; noticed, they hold your look. They threaten a neighbor,
  // and a bird that lands right beside them.
  regal: { nap: 1, rest: 1.4, lap: 1.2, first: [8_000, 18_000], fidget: [60_000, 100_000], gestures: ["signature", "squabble"], noticed: { look: true, clip: null }, petted: "preen", follows: false, answers: "stare" },
};

/** Each species' temper, by its id in `SPECIES`. One not listed (a new species) is timid. */
export const TEMPER_OF: Record<string, Temper> = {
  atratus: "restless",
  aura: "timid",
  burrovianus: "timid",
  melambrotus: "timid",
  papa: "regal",
  vultur: "lazy",
  gymnogyps: "lazy",
  neophron: "restless",
  gypaetus: "bold",
  gypohierax: "restless",
  necrosyrtes: "timid",
  "gyps-fulvus": "bold",
  "gyps-rueppelli": "bold",
  "gyps-coprotheres": "bold",
  "gyps-himalayensis": "bold",
  "gyps-africanus": "bold",
  "gyps-indicus": "bold",
  "gyps-tenuirostris": "bold",
  "gyps-bengalensis": "bold",
  aegypius: "regal",
  torgos: "regal",
  sarcogyps: "bold",
  trigonoceps: "restless",
};

export function temperOf(species: string | null | undefined): Temper {
  return (species && TEMPER_OF[species]) || "timid";
}

/** Where one species departs from its temper, from the real bird: the same temper, its own ways. */
export const TWEAKS: Record<string, Partial<Behavior>> = {
  // The bearded vulture is solitary: no squabbles at a carcass, its own thermal.
  gypaetus: { gestures: ["signature", "preen"], follows: false },
  // The Himalayan, the biggest griffon, is the slowest and the sleepiest of them.
  "gyps-himalayensis": { nap: 0.8, rest: 1.3, lap: 1.2 },
  // Rüppell's flies higher than any bird: wide, quick laps.
  "gyps-rueppelli": { lap: 0.85 },
};

const tuned = new Map<string, Behavior>();
export function behaviorOf(species: string | null | undefined): Behavior {
  const base = TEMPERS[temperOf(species)];
  const tweak = species ? TWEAKS[species] : undefined;
  if (!tweak || !species) return base;
  let b = tuned.get(species);
  if (!b) tuned.set(species, (b = { ...base, ...tweak }));
  return b;
}

/** A small stable number from a bird's key, so a wire's birds never fidget in step. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** How long until a bird's `n`th thing of its own, after it starts resting or after the last. */
export function fidgetDelay(species: string | null | undefined, key: string, n: number): number {
  const b = behaviorOf(species);
  const [low, high] = n < 2 ? b.first : b.fidget;
  return low + (hash(`${key}#${n}`) % 1000) / 1000 * (high - low);
}

/** Which gesture is a bird's `n`th, in turn. Each bird starts at its own place in its temper's
 *  turn (by its key), so a wire's birds do different things in their short rest. */
export function gestureOf(species: string | null | undefined, n: number, key = ""): string {
  const g = behaviorOf(species).gestures;
  return g[(n + hash(key)) % g.length];
}
