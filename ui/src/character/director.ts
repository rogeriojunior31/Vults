// What a bird is doing over time. It receives what its session *wants* it to do and decides
// what it actually shows: clips hold for a minimum time so fast tool calls don't flicker,
// urgent states cut in at once, and a flight always ends with a landing before anything else.

import { clipLength, frameAt, frameWidth, type Clip, type Frame, type SpriteSet } from "./sprites";

/** A clip plays at least this long before a non-urgent change (docs/contributing/animations.md). */
const MIN_MS = 600;
/** States a human must see now. */
const URGENT = new Set(["approval", "question", "fail"]);
/** A step a drawn cast acts out as its own (planning, a helper, the web) that a bird plays as its nearest. */
const NEAREST_STEP: Record<string, string> = { plan: "read", subagent: "search", web: "search", waiting: "sleep" };
/** The clip a set plays for a wanted name; "a|b" asks for a, else b (behavior.ts, clipFor). */
const playable = (set: SpriteSet, name: string): string => {
  for (const n of name.split("|")) {
    if (set.clips[n]) return n;
    const near = NEAREST_STEP[n];
    if (near && set.clips[near]) return near;
  }
  return "idle";
};
/** Width of a species' flight frames, in cells: Zeca's 37, a condor's 73. */
const flyW = (set: SpriteSet) => Math.max(...set.parts.glide.map((r) => r.length));

/**
 * A flight frame by part name, made once per set (the frame cache keys on the object). A species
 * that glides with its wings in a V (the Cathartes) glides that way in the thermal too.
 */
const flightFrames = new WeakMap<SpriteSet, Map<string, Frame>>();
/** A frame with the resting head turned, by frame and head (`Bird.looking`). */
const LOOKED = new WeakMap<Frame, Map<string, Frame>>();
/** The summer molt (December to March): a flight feather missing on each wing. The island sets it
 *  from the date; the lab and the tests keep it off unless asked. */
let molting = false;
export function setMolt(on: boolean): void {
  molting = on;
}
/** December to March, by the local calendar: the season the board chose. */
export const moltSeason = (d: Date): boolean => [11, 0, 1, 2].includes(d.getMonth());

/** A flight frame with its molted parts, when the set has them; the same frame otherwise. */
const MOLTED = new WeakMap<Frame, Frame>();
function molted(set: SpriteSet, shot: Shot): Shot {
  // Only a part that has a molted twin: any other frame stays the same object (a drawn figure's
  // frames are its cache keys).
  if (!molting || shot.frame.layers.length !== 1 || !set.parts[`${shot.frame.layers[0][0]}:molt`]) return shot;
  let frame = MOLTED.get(shot.frame);
  if (!frame) {
    const f = shot.frame;
    frame = { ...f, layers: f.layers.map(([p, x, y]) => [set.parts[`${p}:molt`] ? `${p}:molt` : p, x, y]) };
    MOLTED.set(f, frame);
  }
  return { ...shot, frame };
}

function flightFrame(set: SpriteSet, name: string): Frame {
  let frames = flightFrames.get(set);
  if (!frames) flightFrames.set(set, (frames = new Map()));
  let frame = frames.get(name);
  if (!frame) {
    const part = name === "glide" && set.parts.glide_v ? "glide_v" : name;
    // A part no clip uses sits where the fly clip's frames do (a look lifts them all alike).
    const y = set.clips.fly.frames[0]?.layers[0]?.[2] ?? 0;
    frame = set.clips.fly.frames.find((f) => f.layers[0]?.[0] === part) ?? { ms: 0, dx: 0, dy: 0, layers: [[part, 0, y]] };
    frames.set(name, frame);
  }
  return frame;
}

export interface Shot {
  frame: Frame;
  /** Top-left of the frame, in cells. */
  x: number;
  y: number;
  flip: boolean;
  /** Fainter on the far side of a thermal; 1 everywhere else. */
  alpha?: number;
  /** How far a circling bird leans into the turn, in radians (drawn in whole steps). */
  bank?: number;
}

/**
 * A thermal to circle in, in cells: its centre, its radii (a circle seen from the side: wide and
 * flat), how long one lap takes, and where on it this bird is (radians), so a kettle of birds
 * spreads around it.
 */
export interface Thermal {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  lapMs: number;
  phase: number;
  /** Once a lap, at this fraction of it, the bird plays its signature's flight frames (a species
   *  whose signature happens in the air). `top`: the highest its centre may go; `floor`, if set:
   *  where its centre skims down to at the middle of it. Rows, like `cy`. */
  flourish?: { at: number; top: number; floor?: number };
}

/** Taking off and climbing into the thermal. */
const CLIMB_MS = 1800;
/** A black vulture glides most of the time and flaps in short bursts, every 3.6 s; the wider the
 *  wings, the rarer the bursts (a condor's come about every 10 s). */
const FLAP_EVERY_MS = 3600;
const BLACK_VULTURE_SPAN = 150;
/** Frame rates: a glide is a slow drift, so half the rate looks the same and costs half the GPU. */
const FLY_MS = 1000 / 30;
const GLIDE_MS = 1000 / 15;

export interface Perch {
  /** Where the body's top-left sits when perched, in cells. */
  x: number;
  /** The wire's row. */
  wireY: number;
  /** Rows between the body's top-left and the wire. */
  height: number;
  /** How far right the bird may fly, in cells. */
  skyRight: number;
  /** Highest row it may fly at. */
  skyTop: number;
  /** Circle in a thermal before heading home (needs room). */
  thermal?: boolean;
}

type Leg = { ms: number; shot: (t: number) => Shot };

const ease = (k: number) => k * k * (3 - 2 * k);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

type Point = { x: number; y: number };
const ZERO = { x: 0, y: 0 };
/** Hermite curve: preserve velocity where climbing and landing meet the orbit. */
function curve(a: Point, b: Point, va: Point, vb: Point, t: number, ms: number): Point {
  const u = Math.max(0, Math.min(1, t / ms)), u2 = u * u, u3 = u2 * u;
  const axis = (key: "x" | "y") => (2 * u3 - 3 * u2 + 1) * a[key]
    + (u3 - 2 * u2 + u) * ms * va[key]
    + (-2 * u3 + 3 * u2) * b[key] + (u3 - u2) * ms * vb[key];
  return { x: axis("x"), y: axis("y") };
}

function orbit(th: Thermal, t: number) {
  const a = th.phase + t / th.lapMs * Math.PI * 2;
  const omega = Math.PI * 2 / th.lapMs;
  return { x: th.cx + Math.cos(a) * th.rx, y: th.cy + Math.sin(a) * th.ry,
    vx: -Math.sin(a) * th.rx * omega, vy: Math.cos(a) * th.ry * omega, side: Math.sin(a) };
}

function bank(vx: number) {
  return { bank: Math.max(-0.10, Math.min(0.10, vx * 1.3)) };
}

/**
 * How a species circles a thermal, from its own fly clip: the burst is the clip's beats (up to its
 * first long glide), the glide is the rest (a Cathartes keeps rocking on its V), and the bursts
 * come further apart the wider the wings. Built once per set.
 */
interface Rhythm { burst: Frame[]; burstMs: number; glide: Clip; every: number }
const RHYTHMS = new WeakMap<SpriteSet, Rhythm>();
function rhythm(set: SpriteSet): Rhythm {
  let r = RHYTHMS.get(set);
  if (r) return r;
  const frames = set.clips.fly.frames;
  const cut = frames.findIndex((f) => f.ms >= 400);
  // A clip that opens on its long glide, or has none: its beats are the burst, its glides the rest.
  const beats = (f: Frame) => f.layers[0]?.[0].startsWith("fly_") ?? false;
  const burst = cut > 0 ? frames.slice(0, cut) : frames.filter(beats);
  const glide = cut > 0 ? frames.slice(cut) : frames.filter((f) => !beats(f));
  const burstMs = burst.reduce((n, f) => n + f.ms, 0);
  const every = Math.min(11_000, Math.max(2400, FLAP_EVERY_MS * ((set.span ?? BLACK_VULTURE_SPAN) / BLACK_VULTURE_SPAN) ** 1.5));
  r = { burst, burstMs, glide: { loop: true, frames: glide.length ? glide : [flightFrame(set, "glide")] }, every: Math.max(every, burstMs + 600) };
  RHYTHMS.set(set, r);
  return r;
}

/** A signature's flight frames, centred as the fly clip's are; none for a signature on the perch. */
const AIRBORNE = new WeakMap<SpriteSet, Frame[]>();
function airborne(set: SpriteSet): Frame[] {
  let frames = AIRBORNE.get(set);
  if (!frames) {
    frames = (set.clips.signature?.frames ?? []).filter((f) => f.layers.length === 1).map((f) => ({ ...f, dx: 0 }));
    AIRBORNE.set(set, frames);
  }
  return frames;
}

/**
 * Where a soaring bird is in its once-a-lap flourish at `y` (its centre on the orbit), or null
 * outside it. The signature's rises and falls were drawn from the perch: here they grow from and
 * shrink back to the glide (no jump at either end), never above `top`, and a skimmer comes down
 * toward `floor` wherever on the lap it is.
 */
function flourishAt(set: SpriteSet, th: Thermal, t: number, y: number): { frame: Frame; dy: number } | null {
  const frames = th.flourish ? airborne(set) : [];
  if (!frames.length) return null;
  const length = frames.reduce((n, f) => n + f.ms, 0);
  const into = (t % th.lapMs) - th.flourish!.at * th.lapMs;
  if (into < 0 || into >= length) return null;
  const frame = frameAt({ loop: false, frames }, into);
  const env = Math.sin(Math.PI * into / length);
  const { top, floor } = th.flourish!;
  let dy = (frame.dy - frames[0].dy) * env;
  if (floor !== undefined) dy += Math.max(0, floor - y) * env;
  // Never higher than the top, nor higher than it already is when the orbit sits above it.
  dy = Math.max(dy, Math.min(0, top - y));
  return { frame: { ...frame, dy: 0 }, dy };
}

/** Where a circling bird is in its flap cycle: each bird on its own beat. */
const flapBeat = (t: number, th: Thermal, every: number) =>
  ((t + th.phase * 1000) % every + every) % every;

const wingbeat = (t: number) => ["fly_fold", "fly_up", "fly_down", "glide"][Math.floor(Math.max(0, t) / 65) % 4];

export class Bird {
  private clip = "idle";
  private since = 0;
  private wanted = "idle";
  private sortie: { start: number; legs: Leg[]; ms: number } | null = null;
  private leaving = false;
  /** Circling in a thermal, waiting for something to do, until told otherwise. */
  private soaring: { start: number; thermal: Thermal } | null = null;
  /** A clip played once (a startle, a hello) before going back to what is wanted. */
  private reacting = false;
  /** The reaction gives way to any clip but idle (`react(…, true)`), not only to an urgent one. */
  private yielding = false;
  /** A reaction to play once the current flight lands. */
  private afterLanding: string | null = null;
  /** Where he looks while resting: at the pointer's side, or at you. */
  private look: "left" | "right" | "front" | null = null;
  /** A blink forced until then (the pointer arriving over him). */
  private blinkUntil = 0;

  constructor(
    private readonly set: SpriteSet,
    private readonly perch: Perch,
  ) {}

  /** The wire was laid out again (a wider window): the same bird, perched further along. Its state
   *  and clip go on; a flight under way lands at the new place. */
  resettle(x: number, skyRight: number): void {
    this.perch.x = x;
    this.perch.skyRight = skyRight;
  }

  /** Glide in from the right edge and land, instead of appearing. */
  arrive(now: number): void {
    this.flyLegs(sortie(this.set, this.perch, "arrive"), now);
  }

  /** Take off and fly out of the right edge; `gone` turns true when it is out of sight. */
  leave(now: number): void {
    this.leaving = true;
    if (this.soaring) {
      // Already up: just head off from where it is.
      const from = this.soarShot(now);
      this.soaring = null;
      this.flyLegs(departure(this.set, this.perch, from), now);
      return;
    }
    this.flyLegs(sortie(this.set, this.perch, "leave"), now);
  }

  /**
   * Take off and circle in `thermal` until something else is wanted. Called again while soaring,
   * it only moves the thermal. Ignored mid-flight (it can soar once landed).
   */
  soar(thermal: Thermal, now: number): void {
    if (this.leaving || this.sortie) return;
    if (this.soaring) {
      this.soaring.thermal = thermal;
      return;
    }
    // A drawn figure turns into its bird first: the climb starts after it.
    const lift = this.set.clips.takeoff;
    this.soaring = { start: now + (lift ? clipLength(lift) : 0), thermal };
    this.clip = "fly";
    this.since = now;
  }

  /** The clip it plays now ("fly" in the air): what the tests watch. */
  playing(now: number): string {
    this.settle(now);
    return this.clip;
  }

  isSoaring(): boolean {
    return this.soaring !== null;
  }

  isFlying(): boolean {
    return this.soaring !== null || this.sortie !== null;
  }

  /** The shared sky completed this bird's landing; the local scene resumes on its perch. */
  perchNow(name: string, now: number): void {
    this.sortie = null;
    this.soaring = null;
    this.reacting = false;
    this.afterLanding = null;
    this.wanted = playable(this.set, name);
    this.start(this.wanted === "fly" ? "idle" : this.wanted, now);
  }

  /** A layout change moves the destination, preserving the bird's current flight position. */
  movePerch(perch: Perch, now: number): void {
    if (Object.keys(perch).every(k => perch[k as keyof Perch] === this.perch[k as keyof Perch])) return;
    const from = this.sortie ? this.shot(now) : null;
    const before = this.sortie ? this.sortieAt(Math.max(0, now - this.sortie.start - 1)) : null;
    Object.assign(this.perch, perch);
    if (from && before && this.sortie && !this.leaving) this.flyLegs(landing(this.set, this.perch, from, false,
      { x: from.x - before.x, y: from.y - before.y }), now);
  }

  /** Called down: a quick swoop onto the perch. */
  call(now: number): void {
    this.land(now, true);
  }

  private land(now: number, fast: boolean): void {
    if (!this.soaring) return;
    const from = this.soarShot(now);
    const before = this.soarShot(now - 1);
    const velocity = { x: from.x - before.x, y: from.y - before.y };
    this.soaring = null;
    this.flyLegs(landing(this.set, this.perch, from, fast, velocity), now);
  }

  gone(now: number): boolean {
    return this.leaving && (!this.sortie || now - this.sortie.start >= this.sortie.ms);
  }

  /**
   * Plays a clip once, then goes back to what is wanted. Never over a flight, nor over a state a
   * human must see (a permission, a question, a failure).
   */
  react(name: string, now: number, yielding = false): boolean {
    if (!this.set.clips[name] || this.sortie || this.soaring || this.leaving || URGENT.has(this.wanted)) return false;
    this.reacting = true;
    this.yielding = yielding;
    this.start(name, now);
    return true;
  }

  /** Comes down from above onto the perch, then plays `then` (a hello). */
  dropIn(now: number, then: string | null = null): void {
    const h = helpers(this.set, this.perch);
    // Straight down: a landing from the right would turn and hop first, and the touch-down must
    // flow into the clip (the hello opens with its landing squash).
    const above: Shot = { frame: { ms: 0, dx: 0, dy: 0, layers: [] }, x: h.homeX - flyW(this.set) / 2, y: -10, flip: false };
    this.afterLanding = then;
    this.flyLegs(landing(this.set, this.perch, above, false), now);
  }

  /** Where to look while resting; null lets the idle clip look around on its own. */
  /** True when the look changed (else nothing needs drawing). */
  lookAt(look: "left" | "right" | "front" | null, now: number): boolean {
    if (look === this.look) return false;
    if (look === "front") this.blinkUntil = now + 140;
    this.look = look;
    return true;
  }

  /** What the session wants now: a clip name, or "fly" for a sortie. A soaring bird lands first. */
  want(name: string, now: number): void {
    this.wanted = playable(this.set, name);
    if (this.soaring) this.land(now, URGENT.has(this.wanted));
    this.settle(now);
  }

  shot(now: number, extraBlink = false): Shot {
    this.settle(now);
    // Every flight frame, soaring or on a sortie (take-off, cruise, the way home), molts alike.
    if (this.soaring) return molted(this.set, this.soarShot(now));
    if (this.sortie) return molted(this.set, this.sortieAt(now - this.sortie.start));
    let frame = frameAt(this.set.clips[this.clip], now - this.since);
    if (this.clip === "idle") frame = this.looking(frame, now, extraBlink);
    return { frame, x: this.perch.x, y: this.perch.wireY - this.perch.height, flip: false };
  }

  /** The resting head turned where he looks: at you (front) or over his shoulder (left). */
  private looking(frame: Frame, now: number, extraBlink = false): Frame {
    const resting = frame.layers.findIndex(([part]) => part === "head" || part === "head:blink");
    if (resting < 0 || (!this.look && !extraBlink && now >= this.blinkUntil)) return frame;
    const blink = extraBlink || now < this.blinkUntil || frame.layers[resting][0].endsWith(":blink");
    const pose = this.look === "front" ? "head_front" : this.look === "left" ? "head_back" : "head";
    // Offsets from the side head's socket, as the idle and hello clips place these heads.
    const [dx, dy] = this.look === "front" ? [-2, -1] : this.look === "left" ? [-5, -1] : [0, 0];
    // The same object for the same head: the sprite cache is keyed by frame, and a new one per
    // draw would paint a fresh offscreen canvas on every pointer move.
    const id = `${pose}|${blink}`;
    let byHead = LOOKED.get(frame);
    if (!byHead) LOOKED.set(frame, (byHead = new Map()));
    const hit = byHead.get(id);
    if (hit) return hit;
    const [, x, y] = frame.layers[resting];
    const layers = frame.layers.slice();
    layers[resting] = [blink ? `${pose}:blink` : pose, x + dx, y + dy];
    const looked = { ...frame, layers };
    byHead.set(id, looked);
    return looked;
  }

  /** Milliseconds until the picture changes, to schedule the next draw. */
  nextChange(now: number): number {
    if (this.soaring) {
      const t = now - this.soaring.start;
      // Take-off and wingbeats keep the full rate; a short wing frame would be skipped at 15 fps.
      const r = rhythm(this.set);
      const beat = flapBeat(t, this.soaring.thermal, r.every);
      if (t < CLIMB_MS || beat < r.burstMs || flourishAt(this.set, this.soaring.thermal, t - CLIMB_MS, 0)) return FLY_MS;
      // Never past the next burst's first flap.
      return Math.max(FLY_MS, Math.min(GLIDE_MS, r.every - beat));
    }
    if (this.sortie) return FLY_MS;
    if (now < this.blinkUntil) return this.blinkUntil - now;
    const clip = this.set.clips[this.clip];
    const total = clipLength(clip);
    const t = now - this.since;
    if (!clip.loop && t >= total) return MIN_MS;
    let left = clip.loop ? t % total : t;
    for (const f of clip.frames) {
      if (left < f.ms) return Math.max(16, f.ms - left);
      left -= f.ms;
    }
    return MIN_MS;
  }

  private settle(now: number): void {
    // Soaring lasts until `want` or `call` brings it down.
    if (this.soaring) return;
    if (this.sortie) {
      if (now - this.sortie.start < this.sortie.ms) return;
      // Landed (or out of sight). Fly again only if that is still the job.
      if (this.leaving) return;
      this.sortie = null;
      this.start(this.wanted === "fly" ? "idle" : this.wanted, now);
      if (this.wanted === "fly") this.takeOff(now);
      else if (this.afterLanding) this.react(this.afterLanding, now);
      this.afterLanding = null;
      return;
    }
    if (this.reacting) {
      const clip = this.set.clips[this.clip];
      // A state a human must see cuts in; anything else waits for the reaction to end, except over
      // one that yields (the full crop): then anything but idle cuts in.
      const cut = URGENT.has(this.wanted) || (this.yielding && this.wanted !== "idle");
      if (now - this.since < clipLength(clip) && !cut) return;
      this.reacting = false;
      this.start(this.wanted === "fly" ? "idle" : this.wanted, now);
      if (this.wanted === "fly") this.takeOff(now);
      return;
    }
    if (this.wanted === this.clip) return;
    if (now - this.since < MIN_MS && !URGENT.has(this.wanted)) return;
    if (this.wanted === "fly") this.takeOff(now);
    else this.start(this.wanted, now);
  }

  private start(clip: string, now: number): void {
    this.clip = clip;
    this.since = now;
  }

  private takeOff(now: number): void {
    this.flyLegs(sortie(this.set, this.perch), now);
  }

  private flyLegs(legs: Leg[], now: number): void {
    this.clip = "fly";
    this.since = now;
    this.sortie = { start: now, legs, ms: legs.reduce((s, l) => s + l.ms, 0) };
  }

  /** Where the soaring bird is: climbing out, then round and round the thermal. */
  private soarShot(now: number): Shot {
    const { start, thermal: th } = this.soaring!;
    const t = now - start;
    const h = helpers(this.set, this.perch);
    const entry = orbit(th, 0);
    const lift = this.set.clips.takeoff;
    if (t < 0 && lift) return { frame: frameAt(lift, t + clipLength(lift)), x: this.perch.x, y: this.perch.wireY - this.perch.height, flip: false };
    if (t < 180) return lift ? h.at(h.one("glide"), h.homeX, h.landY, false) : h.perchedShot(t, 1);
    if (t < CLIMB_MS) {
      const pos = (time: number) => curve({ x: h.homeX, y: h.landY }, entry, ZERO,
        { x: entry.vx, y: entry.vy }, time - 180, CLIMB_MS - 180);
      const p = pos(t), before = pos(t - 1);
      const vx = p.x - before.x;
      return { ...h.at(h.one(wingbeat(t - 180)), p.x, p.y, vx < 0), ...bank(vx) };
    }
    const p = orbit(th, t - CLIMB_MS);
    // Short bursts of the species' own beats between long glides, each bird on its own beat.
    const r = rhythm(this.set);
    const beat = flapBeat(t, th, r.every);
    // Once a lap a species whose signature happens in the air does it here, in the thermal.
    const own = flourishAt(this.set, th, t - CLIMB_MS, p.y);
    const frame = own ? own.frame : beat < r.burstMs ? frameAt({ loop: false, frames: r.burst }, beat) : frameAt(r.glide, beat - r.burstMs);
    return {
      ...h.at(frame, p.x, p.y + (own?.dy ?? 0), p.vx < 0), ...bank(p.vx),
      // The far half of the lap (the upper one) is further away: fainter.
      alpha: 0.8 + p.side * 0.2,
    };
  }

  private sortieAt(t: number): Shot {
    const legs = this.sortie?.legs ?? [];
    let left = t;
    for (const leg of legs) {
      if (left < leg.ms) return leg.shot(left);
      left -= leg.ms;
    }
    return legs[legs.length - 1].shot(legs[legs.length - 1].ms);
  }
}

type Mode = "round" | "arrive" | "leave";

/**
 * A flight. "round": crouch, take off with deep beats, flap-and-glide out, turn (or ride a
 * thermal), glide home, flare, touch down, turn to face the island. "arrive": only the way in,
 * from beyond the right edge. "leave": only the way out, past the right edge.
 */
/** Placing a bird: perched (facing either way) or in flight (from its centre). */
function helpers(set: SpriteSet, p: Perch) {
  const perched = set.clips.idle;
  const one = (name: string): Frame => flightFrame(set, name);
  const W = flyW(set);
  // Facing left keeps the body where it was: mirror around the body's centre (10 cells in).
  const perchedShot = (t: number, dy: number, flip = false): Shot => {
    const f = frameAt(perched, t);
    const x = flip ? p.x + 21 - frameWidth(set, f) : p.x;
    return { frame: { ...f, dy: f.dy + dy }, x, y: p.wireY - p.height, flip };
  };
  // Flight frames are placed from the bird's centre.
  const at = (frame: Frame, cx: number, cy: number, flip: boolean): Shot => ({
    frame,
    x: cx - W / 2,
    y: cy - 8,
    flip,
  });
  // The perched body is centred about 10 cells in; flight frames on their middle column. A flight
  // frame's centre must be at `landY` for its body to match the perched body.
  return { one, perchedShot, at, W, homeX: p.x + 10, landY: p.wireY - p.height + 6 };
}

/** A drawn figure's own take-off or landing on its perch (a warrior burning into its bird and back
 *  out of it), when it has one. */
function onPerch(set: SpriteSet, p: Perch, name: "takeoff" | "land"): Leg[] {
  const clip = set.clips[name];
  if (!clip) return [];
  return [{ ms: clipLength(clip), shot: (t) => ({ frame: frameAt(clip, t), x: p.x, y: p.wireY - p.height, flip: false }) }];
}

/** The centre of a flight frame, from the shot that drew it. */
const centre = (s: Shot, w: number) => ({ x: s.x + w / 2, y: s.y + 8 });

/**
 * Down from wherever it is in the sky: a glide home, wings up to brake, touch down. `fast` is a
 * bird called down by the user: a swoop, no looking around.
 */
function landing(set: SpriteSet, p: Perch, from: Shot, fast: boolean, velocity = ZERO): Leg[] {
  const h = helpers(set, p);
  const start = centre(from, h.W);
  const left = start.x > h.homeX;
  const glideMs = fast ? 380 : Math.min(Math.max(600, Math.abs(start.x - h.homeX) * 22), 2400);
  const legs: Leg[] = [
    {
      ms: glideMs,
      shot: (t) => {
        const pos = (time: number) => curve(start, { x: h.homeX, y: h.landY - 3 }, velocity, ZERO, time, glideMs);
        const at = pos(t), before = pos(t - 1);
        const vx = t === 0 ? velocity.x : at.x - before.x;
        return { ...h.at(h.one("glide"), at.x, at.y, Math.abs(vx) < 0.00001 ? left : vx < 0),
          ...bank(vx), alpha: lerp(from.alpha ?? 1, 1, t / glideMs) };
      },
    },
    {
      ms: fast ? 200 : 360,
      shot: (t) => h.at(h.one(t < (fast ? 130 : 240) ? "fly_up" : "fly_down"), h.homeX, lerp(h.landY - 3, h.landY, t / (fast ? 200 : 360)), left),
    },
  ];
  const down = onPerch(set, p, "land");
  if (down.length) return [...legs, ...down];
  legs.push({ ms: 140, shot: (t) => h.perchedShot(t, 1, left) });
  if (!fast && left) {
    // Look around, then hop to face the island again.
    legs.push(
      { ms: 500, shot: (t) => h.perchedShot(t, 0, true) },
      { ms: 120, shot: (t) => h.perchedShot(t, -2, true) },
      { ms: 120, shot: (t) => h.perchedShot(t, -1) },
    );
  }
  return legs;
}

/** Off past the right edge, from wherever it is in the sky. */
function departure(set: SpriteSet, p: Perch, from: Shot): Leg[] {
  const h = helpers(set, p);
  const start = centre(from, h.W);
  const offX = p.skyRight + h.W;
  const ms = Math.min(Math.max(400, (offX - start.x) * 22), 2400);
  return [{ ms, shot: (t) => h.at(frameAt(set.clips.fly, t), lerp(start.x, offX, t / ms), start.y, false) }];
}

function sortie(set: SpriteSet, p: Perch, mode: Mode = "round"): Leg[] {
  const fly = set.clips.fly;
  const { one, perchedShot, at, homeX, W } = helpers(set, p);
  const cruiseY = p.skyTop + 8;
  const offX = p.skyRight + W;
  const farX = mode === "round" ? p.skyRight - W / 2 : offX;
  const span = Math.max(10, farX - homeX);
  // About 45 cells a second, but never a long wait on a wide sky.
  const outMs = Math.min(span * 22, 2800);
  const homeMs = Math.min(span * 26, 3200);
  // Where a flight frame's centre must be for its body to match the perched body.
  const landY = p.wireY - p.height + 6;

  const lift = onPerch(set, p, "takeoff");
  const out: Leg[] = [
    ...(lift.length ? lift : [{ ms: 180, shot: (t: number) => perchedShot(t, 1) }]),
    {
      ms: 700,
      shot: (t) => {
        const k = ease(t / 700);
        const beat = wingbeat(t);
        return at(one(beat), lerp(homeX, homeX + span * 0.2, k), lerp(p.wireY - 12, cruiseY, k), false);
      },
    },
    {
      ms: outMs,
      shot: (t) => at(frameAt(fly, t), lerp(homeX + span * 0.2, farX, t / outMs), cruiseY + Math.sin(t / 380) * 1.5, false),
    },
  ];
  const thermal: Leg[] = p.thermal
    ? [
        {
          ms: 4200,
          shot: (t) => {
            const a = (t / 4200) * Math.PI * 2;
            const r = Math.min(26, span / 3);
            return at(one("glide"), farX - r + Math.cos(a) * r, cruiseY - (t / 4200) * 6 + Math.sin(a) * 3, Math.sin(a) > 0);
          },
        },
      ]
    : [];
  const backFrom = cruiseY - (p.thermal && mode === "round" ? 6 : 0);
  const back: Leg[] = [
    {
      ms: homeMs,
      shot: (t) => {
        const k = ease(t / homeMs);
        const frame = t < homeMs * 0.3 ? frameAt(fly, t) : one("glide");
        return at(frame, lerp(farX, homeX, k), lerp(backFrom, landY - 3, k), true);
      },
    },
    // Wings up to brake, then a last beat as the feet touch.
    {
      ms: 360,
      shot: (t) => at(one(t < 240 ? "fly_up" : "fly_down"), homeX, lerp(landY - 3, landY, t / 360), true),
    },
    // Touch down facing the way it flew, look around, then hop to face the island again; a drawn
    // figure forms back out of its bird instead.
    ...(onPerch(set, p, "land").length ? onPerch(set, p, "land") : [
      { ms: 140, shot: (t: number) => perchedShot(t, 1, true) },
      { ms: 600, shot: (t: number) => perchedShot(t, 0, true) },
      { ms: 120, shot: (t: number) => perchedShot(t, -2, true) },
      { ms: 120, shot: (t: number) => perchedShot(t, -1) },
    ]),
  ];
  if (mode === "arrive") return back;
  if (mode === "leave") return out;
  return [...out, ...thermal, ...back];
}
