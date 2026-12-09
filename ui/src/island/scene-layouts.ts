// Scene layout geometries and pixel-aligned zoom helpers for Compact, Focus, Habitat, and Nest stages.
import { SIZE_ROOM } from "../character/sprites";

/** Where everything sits, in CSS pixels. */
export interface SceneLayout {
  width: number;
  height: number;
  /** A wire across the whole canvas at this row; null puts a short perch under each bird. */
  wire: number | null;
  zeca: { x: number; wire: number; scale: number } | null;
  vults: {
    scale: number;
    max: number;
    at: (slot: number) => { x: number; wire: number };
  };
  /** Highest row a flight may reach. */
  skyTop: number;
  /** Birds fly in and off (it needs room); otherwise they just appear and go. */
  flights: boolean;
  /** A vult sits at its place in the list, and moves up when one above it leaves. */
  reflow: boolean;
  /** A mark over each bird's head for its state (a bang, a thought bubble); off where it won't fit. */
  emotes: boolean;
  /** Rows over the layout's top the canvas also draws in (a condor's hop, a brute's raised arm),
   *  pulled up over what is above it so the page does not move. */
  headroom?: number;
}

/** Places in CSS pixels, as whole screen pixels under `zoom`. */
export function zoomed(at: SceneLayout["vults"]["at"], zoom: number): SceneLayout["vults"]["at"] {
  if (zoom === 1) return at;
  return (slot) => {
    const p = at(slot);
    return { x: Math.round(p.x * zoom), wire: Math.round(p.wire * zoom) };
  };
}

/** A layout in CSS pixels, in screen pixels under `zoom`: the places and wire move, the scales stay.
 *  Whole pixels: a fraction would stretch a column of the canvas and smear the wire over two rows. */
export function onScreen(layout: SceneLayout, zoom: number): SceneLayout {
  if (zoom === 1) return { ...layout };
  const z = (n: number) => Math.round(n * zoom);
  return {
    ...layout,
    width: z(layout.width),
    height: z(layout.height),
    wire: layout.wire === null ? null : z(layout.wire),
    skyTop: z(layout.skyTop),
    headroom: layout.headroom && z(layout.headroom),
    zeca: layout.zeca && { ...layout.zeca, x: z(layout.zeca.x), wire: z(layout.zeca.wire) },
    vults: { ...layout.vults, at: zoomed(layout.vults.at, zoom) },
  };
}

/** Width of a perched bird at 1x, in CSS pixels. */
export const BIRD_W = 24;

/** Mini, the pill (ADR 0006, the prototype's): no text, only the flock. Zeca on the left, up to
 *  eight vults spread along the wire after him. */
export const COMPACT_W = 340;
export const COMPACT_H = 38;
export const COMPACT_SCENE: SceneLayout = {
  width: COMPACT_W,
  height: COMPACT_H,
  wire: 33,
  zeca: { x: 12, wire: 33, scale: 1 },
  vults: {
    scale: 1,
    max: 8,
    at: (slot) => ({ x: 52 + slot * 36, wire: 33 }),
  },
  skyTop: 0,
  flights: true,
  reflow: false,
  // No room over their heads: the badges say it.
  emotes: false,
};

/** The pill's places for `n` vults: spread evenly from after Zeca to the right end. */
export function compactAt(n: number, width = COMPACT_W, reserved = 0): SceneLayout["vults"]["at"] {
  const first = 52;
  const last = Math.max(first, width - 14 - BIRD_W - reserved);
  const step = n > 1 ? (last - first) / (n - 1) : 0;
  return (slot) => ({ x: Math.round(first + slot * step), wire: 33 });
}

/** Zeca large (3x) on his own piece of wire, with room over his head for a mark. */
export const FOCUS_W = 112;
export const FOCUS_H = 108;
export const FOCUS_SCENE: SceneLayout = {
  width: FOCUS_W,
  height: FOCUS_H,
  wire: 96,
  zeca: { x: (FOCUS_W - 3 * 24) / 2, wire: 96, scale: 3 },
  vults: { scale: 1, max: 0, at: () => ({ x: 0, wire: 0 }) },
  skyTop: 0,
  flights: false,
  reflow: false,
  emotes: true,
};

/** Quick's habitat (ADR 0006, the prototype's): every other session's vult at 2x on one wire across
 *  the island, its name under it; a click picks one. */
export const HABITAT_W = 420;
export const HABITAT_H = 84;
/** Places on the wire, and each vult's column: its bird in the middle, its name under it. */
export const HABITAT_PLACES = 6;
export const HABITAT_COLUMN = HABITAT_W / HABITAT_PLACES;
export const HABITAT_SCENE: SceneLayout = {
  width: HABITAT_W,
  height: HABITAT_H,
  wire: 78,
  zeca: null,
  vults: {
    scale: 2,
    // Six places; past them the last is the island's +N, for the rest.
    max: HABITAT_PLACES,
    at: (slot) => ({ x: Math.round(slot * HABITAT_COLUMN + (HABITAT_COLUMN - BIRD_W * 2) / 2), wire: 78 }),
  },
  skyTop: 0,
  flights: true,
  reflow: true,
  emotes: true,
};

/** The Nest's Flock (ADR 0006, the prototype's stage): the flock at 3x on one wire across the
 *  pane, one bird over each roost card (`Scene.resize` sets the width and the places). */
export const NEST_HABITAT_W = 440;
export const NEST_HABITAT_H = 126;
export const NEST_HABITAT_WIRE = 116;
export const NEST_HABITAT_SCENE: SceneLayout = {
  width: NEST_HABITAT_W,
  height: NEST_HABITAT_H,
  wire: NEST_HABITAT_WIRE,
  zeca: null,
  vults: {
    scale: 3,
    max: 4,
    at: (slot) => ({ x: slot * 110 + 19, wire: NEST_HABITAT_WIRE }),
  },
  skyTop: 0,
  flights: true,
  reflow: true,
  emotes: true,
  // A condor's startle hops 19 px over the stage.
  headroom: 22,
};

/** Rows over the wire the Nest's stage gives a figure. A preview (a card, a portrait, a face)
 *  draws with it, so a character stands beside a bird as it does on the wire, at any zoom. */
export const STAGE_ROOM = SIZE_ROOM;
