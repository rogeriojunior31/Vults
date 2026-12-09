import type { Flock } from "../../bridge";
import { tk } from "../../i18n";

/** Who each flock draws from, as `vults-core`'s `Flock::pool` lists them (crates/core/src/flock.rs). */
export const FLOCK_POOLS: Record<Flock, string[]> = {
  brazil: ["atratus", "aura", "burrovianus", "melambrotus"],
  americas: ["atratus", "aura", "burrovianus", "melambrotus", "vultur", "gymnogyps"],
  world: ["atratus", "aura", "burrovianus", "melambrotus", "vultur", "gymnogyps", "neophron", "gypaetus", "gypohierax",
    "necrosyrtes", "gyps-fulvus", "gyps-rueppelli", "gyps-coprotheres", "gyps-himalayensis", "gyps-africanus", "gyps-indicus",
    "gyps-tenuirostris", "gyps-bengalensis", "aegypius", "torgos", "sarcogyps"],
};

export const FLOCKS: { value: Flock; label: string }[] = [
  { value: "brazil", label: tk("Brazil") },
  { value: "americas", label: tk("The Americas") },
  { value: "world", label: tk("The world") },
];

