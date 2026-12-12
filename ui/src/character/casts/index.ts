// Every cast the flock can be drawn as: the birds ("vults"), and each folder here holding a
// cast.json, one drawn sheet per member and the pack.json that pins them (the Vults Warriors are
// one). A new cast is a new folder: the core reads the same cast.json (crates/core/build.rs), the app
// builds the pack in and serves each sheet once it has checked it (app/src/packs.rs).
import { speciesSet } from "../flock";
import { dress } from "../looks";
import type { SpriteSet } from "../sprites";
import { drawnPack, type Member, type Pack } from "../drawn/pack";
import type { DrawnSheet } from "../drawn/sheet";
import { tk } from "../../i18n";
import { Bridge } from "../../bridge";
import { onEvent } from "../../watch";

import { fullSet } from "../drawn/sheet";
export { fullSet };

export type CastId = string;

export interface CastMember extends Member {
  cast: CastId;
  /** The cast's group it is listed under (an era); "" for none. */
  group: string;
}

export interface CastEntry {
  id: CastId;
  /** English; shown through t(). */
  label: string;
  groups: readonly { id: string; label: string }[];
  members: readonly CastMember[];
  /** Its face in the Type list: the birds' black vulture, a cast's `icon` member. */
  iconSet(): SpriteSet;
}

export interface CastFile {
  id: string;
  label: string;
  icon?: string;
  groups?: { id: string; label: string }[];
  members: { id: string; look: string; species: string; group?: string; label: string }[];
}

const FILES = import.meta.glob<CastFile>("./*/cast.json", { eager: true, import: "default" });

// The app sends the sheet's bytes as checked (app/src/packs.rs), not wrapped in a JSON string.
const sheetOf = (cast: CastId, member: string) => (): Promise<DrawnSheet> =>
  Bridge.castSheet(cast, member).then((bytes) => JSON.parse(new TextDecoder().decode(bytes)) as DrawnSheet);

export const VULTS: CastId = "vults";

function drawnOf(file: CastFile): { entry: CastEntry; pack: Pack<CastMember> } {
  const members = file.members.map((m): CastMember => ({
    id: m.id, lookId: m.look, species: m.species, label: m.label, cast: file.id, group: m.group ?? "",
  }));
  // The pack names a sheet by its member's id alone.
  const loaders = Object.fromEntries(members.map((m) => [`./${m.id}.json`, sheetOf(file.id, m.id)]));
  const pack = drawnPack(members, loaders);
  const face = members.find((m) => m.id === file.icon) ?? members[0];
  const iconSet = (): SpriteSet => (face && pack.set(face)) || speciesSet(face?.species ?? "atratus");
  return { entry: { id: file.id, label: file.label, groups: file.groups ?? [], members, iconSet }, pack };
}

const DRAWN = Object.values(FILES).sort((a, b) => a.id.localeCompare(b.id)).map(drawnOf);

/** The birds first, then each drawn cast. */
export const CASTS: CastEntry[] = [
  { id: VULTS, label: tk("Vults"), groups: [], members: [], iconSet: () => speciesSet("atratus") },
  ...DRAWN.map((d) => d.entry),
];

/** Every drawn member of every cast, each a look Zeca or a specialist may wear. */
export const FIGURES: CastMember[] = DRAWN.flatMap((d) => d.entry.members);

// Casts from packs the user installed (app/src/packs.rs, user): added to the same lists, which
// stay the same arrays, so every page reads them as it reads a built-in cast. Their names are the
// pack's own words (no catalog has them; t() keeps them as written).
const changed = new Set<() => void>();
function addCasts(files: readonly CastFile[]): void {
  let added = false;
  for (const file of files) {
    if (DRAWN.some((d) => d.entry.id === file.id)) continue;
    const d = drawnOf(file);
    DRAWN.push(d);
    for (const [fn, stops] of readyStops) stops.push(d.pack.onReady(fn));
    CASTS.push(d.entry);
    FIGURES.push(...d.entry.members);
    added = true;
  }
  if (added) changed.forEach((fn) => fn());
}

let userCasts: Promise<void> | null = null;
let heard = false;
const readUserCasts = () => Bridge.userCasts().then(addCasts, () => { userCasts = null; });
/** Asks the app once for the installed casts, and again each time a pack is installed. */
export function loadUserCasts(): Promise<void> {
  if (!userCasts) {
    // A failed read is asked again on the next call (each view), not kept as an empty answer.
    if (!heard) { heard = true; onEvent("casts", () => void readUserCasts()); }
    userCasts = readUserCasts();
  }
  return userCasts;
}

/** Called when an installed pack's cast joins the lists; returns the way to stop. */
export function onCastsChanged(fn: () => void): () => void {
  changed.add(fn);
  return () => changed.delete(fn);
}

const packOf = (castId: CastId) => DRAWN.find((d) => d.entry.id === castId)?.pack;

export function memberByLook(look: string | null | undefined): CastMember | undefined {
  for (const d of DRAWN) {
    const m = d.pack.byLook(look);
    if (m) return m;
  }
  return undefined;
}

export const isFigureLook = (look: string | null | undefined): boolean => !!memberByLook(look);

/** The cast a look belongs to: a member's cast, else the birds. */
export const castOfLook = (look: string | null | undefined): CastId => memberByLook(look)?.cast ?? VULTS;

/** The member of `castId` that stands for `species`, or a steady one when none does. */
export function memberFor(castId: CastId, species: string): CastMember | null {
  const d = DRAWN.find((x) => x.entry.id === castId);
  if (!d) return null;
  const all = d.entry.members;
  if (!all.length) return null;
  const own = d.pack.bySpecies(species);
  if (own) return own;
  let h = 0;
  for (const c of species) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return all[h % all.length]!;
}

// Each listener's stops, one a cast: a cast that joins later (a pack installed) is heard too.
const readyStops = new Map<() => void, (() => void)[]>();
/** Called each time any member's sheet arrives, a later cast's too; returns the way to stop. */
export function onFigureReady(fn: () => void): () => void {
  readyStops.set(fn, DRAWN.map((d) => d.pack.onReady(fn)));
  return () => { readyStops.get(fn)?.forEach((s) => s()); readyStops.delete(fn); };
}

let cast: CastId = VULTS;
/** The view's `cast` (Settings → Type). */
export function setCast(next: CastId | undefined): void {
  if (next) cast = next;
}
export const castNow = (): CastId => cast;

/** The member a figure is drawn as, or null for the bird. A figure look always is one; a figure
 *  that follows the Type (a session) is its species' member of the cast on. Zeca and a specialist do
 *  not follow it: their own look says bird or which member. */
export function figureFor(species: string, look: string | null | undefined, followCast = true): CastMember | null {
  const picked = memberByLook(look);
  if (picked) return picked;
  return followCast ? memberFor(cast, species) : null;
}

/** What a figure of `species` wearing `look` is drawn as: its member once loaded, else the bird
 *  dressed in the look (a figure look on a bird dresses nothing). */
export function figureSet(species: string, look: string | null | undefined, followCast = true): SpriteSet {
  const m = figureFor(species, look, followCast);
  return (m && packOf(m.cast)?.set(m)) || dress(speciesSet(species), isFigureLook(look) ? null : look ?? null);
}

/** Resolves once the figure's sheet is in (at once for a bird). */
export function figureReady(species: string, look: string | null | undefined, followCast = true): Promise<void> {
  const m = figureFor(species, look, followCast);
  return (m && packOf(m.cast)?.ready(m)) || Promise.resolve();
}

export const membersOf = (castId: CastId): readonly CastMember[] => CASTS.find((c) => c.id === castId)?.members ?? [];

/** Where a specialist lands when its Type changes: that cast's member for its species, or the bird
 *  with no look. */
export function switchCast(castId: CastId, species: string): { species: string; look: string } {
  const m = memberFor(castId, species);
  return m ? { species: m.species, look: m.lookId } : { species, look: "none" };
}
