// One persistent bird per resting session (idle, or finished and waiting for the next prompt),
// shared by the compact and open island.
import { TINTS, tintOf } from "../agent-tint";
import { behaviorOf } from "../character/flock/temper";
import { pixelRatio, watchPixelRatio } from "../pixel-ratio";
import { Bird, type Perch, type Thermal } from "../character/director";
import { FrameCache, frameWidth, type SpriteSet } from "../character/sprites";
import { Clock } from "../clock";
import type { SessionView } from "../bridge";
import { sessionKey } from "../session-key";
import { clipFor, musicOn } from "./behavior";
import { dayPart } from "./daypart";
import { perchOf } from "../character/zeca";
import { SPECIES, perchedSignature, speciesSet } from "../character/flock";
import { hash as hashOf, speciesOf, zecaSpecies } from "./flock";

export type SkyPerch = { x: number; y: number; scale: number };
/** The island's rectangle in the sky's coordinates, with its corner radius: the flock stays inside. */
export type SkyBox = {
  left: number; top: number; width: number; height: number; radius: number;
  /** The cards in the sky's coordinates: a visitor passes behind them, never over their text,
   *  and the flock behind a connector's card and every card holding a decision. */
  cards?: { left: number; top: number; width: number; height: number; radius: number; decision?: boolean }[];
};
/**
 * A species whose signature happens in the air (Rüppell's climbs higher, the lesser yellow-headed
 * skims the grass, the white-backed lands in a crowd, the white-rumped shows its white) does it
 * once a lap while it soars, at its own point of the lap; the grass-skimmer dips toward the
 * island's floor. Every other species keeps its signature on the perch.
 */
function flourish(set: SpriteSet, hash: number, b: SkyBox): Thermal["flourish"] {
  if (perchedSignature(set) || !set.clips.signature) return undefined;
  // A flight frame's centre sits 8 rows under its top and 9 over its bottom: keep it whole.
  const top = b.top + 9;
  // The bird's own set, not its session's species: a bird that became king mid-flight stays what it is.
  const floor = set === speciesSet("burrovianus") ? b.top + b.height - 10 : undefined;
  return { at: 0.3 + (hash % 3) * 0.15, top, floor };
}

/** Room kept between a circling bird and the island's edge. */
const MARGIN = 14;
const key = sessionKey;
const REST_MS = 30_000;
/** How far (radians) a bird trails the one whose thermal it joined. */
const TRAIL = 0.55;
/** Resting birds go up, only by day (no sun, no thermal); with a song playing the idle ones court
 *  on the wire instead. */
const resting = (s: SessionView) =>
  s.rested !== false && s.rested !== null && dayPart() === "day"
    && ((s.status === "idle" && !musicOn()) || s.status === "finished");

/**
 * Each species at its height in the sky, as in nature: the Cathartes low, sniffing for food, the
 * black vulture above them, watching, and the condors, the king and the Old World's high. -1 is
 * low, 0 the middle, 1 high.
 */
export function floorOf(species: string): -1 | 0 | 1 {
  if (["aura", "burrovianus", "melambrotus"].includes(species)) return -1;
  if (species === "atratus") return 0;
  return 1;
}
// Older illustrative states have no core rest clock; production always supplies it. Its temper
// sets how long a bird stays on the wire before it goes up: a condor waits, a black vulture won't.
const restMs = (species: string) => REST_MS * behaviorOf(species).rest;
// The core says rested after its 30 s; a slow temper (a condor, a king) stays on past that for
// the rest of its own (a quick one goes then: the core's rest is the shortest there is).
const restAfter = (s: SessionView) => s.rested === true ? Math.max(0, restMs(s.species) - REST_MS) : restMs(s.species);
/** A resting bird sleeps on the wire first (the scene's nap): it goes up only after this long, so a
 *  bird in the sky has been idle a while and one on the wire says at a glance whether it works. */
const FIRST_FLIGHT_MS = 4 * 60_000;
/** Laps a flight lasts before the bird comes back to the wire and sleeps again. */
const SORTIE_LAPS = 2;
/** Between two flights while it keeps resting: 8 to 12 minutes, by its key, so a wire never flies in step. */
const flyEvery = (hash: number) => (8 + (hash % 5)) * 60_000;
/**
 * Each running subagent shows as a scout: a small Cathartes (the vultures that find food by smell)
 * taking off from its session's perch and circling low near it, gone when the subagent ends.
 */
const SCOUT_SPECIES = ["burrovianus", "aura", "melambrotus"];
const SCOUTS_PER_SESSION = 3;
const SCOUTS_MAX = 6;
/** The folded island is a thin pill: scouts fly only where there is room. */
const SCOUT_ROOM = 60;
/**
 * Now and then, while sessions are open, a vulture from outside the flock (a condor, a griffon)
 * glides in, rides the island's thermal once and goes on its way, never landing.
 */
const VISIT_EVERY_MS: [number, number] = [10 * 60_000, 20 * 60_000];
const VISIT_LAP_MS = 11_000;
const WIDTH = 880;
/** The island's surface (app/src/runtime.rs ISLAND_SIZE): the open island reaches 634 on screen. */
const HEIGHT = 640;

export class Sky {
  readonly canvas = document.createElement("canvas");
  private readonly ctx: CanvasRenderingContext2D;
  private readonly caches = new Map<SpriteSet, FrameCache>();
  /** One accent map per color, so a flapping frame allocates none for the band. */
  private readonly accents = new Map<string, { A: string }>();
  private accentOf(color: string): { A: string } {
    let a = this.accents.get(color);
    if (!a) this.accents.set(color, (a = { A: color }));
    return a;
  }
  private readonly birds = new Map<string, {
    bird: Bird; set: SpriteSet; session: SessionView; idleAt: number | null; airborne: boolean;
    landingAt: number | null; scale: number; leaving: boolean; hash: number;
    takeoffAt: number; launchScale: number; music: boolean; part: string;
    /** When it may next take off, and when its flight ends. */
    flyAt?: number; landAt?: number;
    /** The thermal it circles in while up; kept while it trails another bird's. */
    thermal?: Thermal; follows?: boolean;
    /** The session whose bird's thermal it joined, while it trails it. */
    leader?: string;
  }>();
  /** By "<session key>#<n>": a scout for each of a session's running subagents. */
  private readonly scouts = new Map<string, { bird: Bird; set: SpriteSet; owner: string; index: number; leaving: boolean }>();
  private sessions: SessionView[] = [];
  private visitor: { bird: Bird; set: SpriteSet; leaveAt: number | null; leaving: boolean } | null = null;
  /** The user's choice in Settings → Flock; on by default. */
  private visitors = true;
  /** When the next visit is due; set once there are sessions to visit. */
  private nextVisit: number | null = null;
  private dpr = pixelRatio();
  private timer: number | undefined;
  /** Where the last frame drew (the island's box then), or null when it drew nothing. */
  private painted: SkyBox | null = null;
  private active = true;
  private readonly motion = matchMedia("(prefers-reduced-motion: reduce)");
  private anchors = new Map<string, SkyPerch>();
  private box: SkyBox = { left: 0, top: 0, width: WIDTH, height: 40, radius: 14 };
  private colors: Record<string, string> | null = null;
  /** The open connector's card and the cards holding a decision, from `box.cards`: the flock passes
   *  behind them, as a visitor does, so a bird never crosses Allow or Deny. Over the overview's
   *  other cards the flock still flies in front. */
  private shields: NonNullable<SkyBox["cards"]> = [];

  constructor(private readonly changed: () => void) {
    this.canvas.className = "scene flock-sky";
    this.canvas.setAttribute("aria-hidden", "true");
    this.canvas.width = WIDTH * this.dpr;
    this.canvas.height = HEIGHT * this.dpr;
    this.ctx = this.canvas.getContext("2d")!;
    watchPixelRatio(ratio => {
      if (ratio === this.dpr) return;
      this.dpr = ratio;
      this.caches.clear();
      this.canvas.width = WIDTH * ratio;
      this.canvas.height = HEIGHT * ratio;
      this.painted = null;
      if (this.active) this.draw();
    });
    document.addEventListener("themechange", () => {
      this.colors = null;
      if (this.active) this.draw();
    });
    this.motion.addEventListener("change", () => {
      this.updateScouts(Clock.now());
      this.draw();
    });
  }

  owns(id: string): boolean { return this.birds.get(id)?.airborne ?? false; }

  /** The pointer rests on this session's place (Mini): its bird, if up, comes down to it now and
   *  rests there a while before it may fly again. */
  call(id: string): void {
    const f = this.birds.get(id);
    if (!f || !f.airborne || f.leaving || !f.bird.isSoaring()) return;
    const now = Clock.now();
    f.bird.want("idle", now);
    f.landingAt = now;
    f.landAt = undefined;
    f.flyAt = now + flyEvery(f.hash);
    this.draw();
  }

  /** Whether a visitor is in the sky (the tests watch it). */
  visiting(): boolean { return this.visitor !== null; }

  setVisitors(on: boolean): void {
    this.visitors = on;
    if (!on && this.visitor && !this.visitor.leaving) {
      this.visitor.leaving = true;
      this.visitor.bird.leave(Clock.now());
    }
  }

  /** A visitor now (the lab's `?visitor=1`, the tests); the next one comes on schedule. */
  visit(): void {
    if (this.spawn()) this.draw();
  }

  /** A visitor joins the sky (drawn from the next draw on); false when one is already there. */
  private spawn(): boolean {
    if (this.visitor) return false;
    // A species nobody on the wire is (Zeca included), the rarer the better: the Old World's and
    // the condors.
    const present = new Set([zecaSpecies(), ...this.sessions.map((s) => s.species)]);
    const rare = SPECIES.filter((s) => (s.family === "old-world" || s.tall) && !present.has(s.id));
    const pick = rare[Math.floor(Math.random() * rare.length)] ?? SPECIES[0];
    const set = speciesSet(pick.id);
    // Its lap starts when it first flies in, not when it was called (the sky may be hidden then).
    this.visitor = { bird: new Bird(set, this.visitorPerch(set)), set, leaveAt: null, leaving: false };
    return true;
  }

  /** Beyond the island's right edge, high: where a visitor comes from and goes back to. */
  private visitorPerch(set: SpriteSet): Perch {
    const b = this.box;
    return { x: b.left + b.width + 30, wireY: b.top - 10, height: perchOf(set), skyRight: b.left + b.width, skyTop: b.top + 4 };
  }

  private scheduleVisit(now: number): void {
    const [low, high] = VISIT_EVERY_MS;
    this.nextVisit = now + low + Math.random() * (high - low);
  }

  /** Scouts circling (`live`), and all of them with those still flying off (the tests count them). */
  scouting(): { live: number; all: number } {
    return { live: [...this.scouts.values()].filter((s) => !s.leaving).length, all: this.scouts.size };
  }

  update(sessions: SessionView[], active: boolean): void {
    const now = Clock.now();
    this.active = active;
    const present = new Set(sessions.map(key));
    for (const [id, f] of this.birds) {
      if (present.has(id) || f.leaving) continue;
      if (f.airborne) { f.bird.leave(now); f.leaving = true; }
      else this.birds.delete(id);
    }
    for (const session of sessions) {
      const id = key(session);
      let f = this.birds.get(id);
      const set = speciesOf(id);
      // A bird on its perch takes its session's species at once (it just became king).
      if (f && !f.leaving && !f.airborne && f.set !== set) {
        f.set = set;
        f.bird = new Bird(set, this.perch(this.anchors.get(id) ?? { x: WIDTH / 2, y: 22, scale: 1 }, set));
        // The scene starts the new bird's clip over: its rest starts over too.
        if (f.idleAt !== null) f.idleAt = now;
      }
      if (!f || f.leaving) {
        const anchor = this.anchors.get(id) ?? { x: WIDTH / 2, y: 22, scale: 1 };
        const hash = hashOf(id);
        f = { bird: new Bird(set, this.perch(anchor, set)), set, session, idleAt: null,
          airborne: false, landingAt: null, scale: anchor.scale, leaving: false, hash,
          takeoffAt: now, launchScale: anchor.scale, music: musicOn(), part: dayPart() };
        this.birds.set(id, f);
      }
      // A song starting or stopping, or the hour turning, counts as a change: birds come down, or
      // go up again after a rest.
      const statusChanged = f.session.status !== session.status || f.music !== musicOn() || f.part !== dayPart();
      f.music = musicOn();
      f.part = dayPart();
      f.session = session;
      if (resting(session)) {
        if (f.idleAt === null || statusChanged) {
          f.idleAt = now;
          f.flyAt = f.landAt = undefined;
          // A finished bird keeps its done clip until it takes off; the scene plays it.
          if (session.status === "idle" && !f.bird.isSoaring()) f.bird.want("idle", now);
        }
      } else {
        f.idleAt = null;
        f.flyAt = f.landAt = undefined;
        if (f.bird.isSoaring()) {
          // Keep web work on its perch after landing; the scene owns its next sortie.
          f.bird.want(clipFor(session) === "fly" ? "idle" : clipFor(session), now);
          f.landingAt = now;
        }
      }
    }
    this.sessions = sessions;
    if (sessions.length === 0) this.nextVisit = null;
    else if (this.nextVisit === null) this.scheduleVisit(now);
    this.updateScouts(now);
    this.draw();
  }

  /** Sends out and calls back scouts to match the sessions; true when one was sent out. */
  private updateScouts(now: number): boolean {
    const wanted = new Map<string, { owner: string; index: number }>();
    let sent = false;
    const calm = this.motion.matches || document.body.classList.contains("still");
    let total = 0;
    for (const s of calm || this.box.height < SCOUT_ROOM ? [] : this.sessions) {
      const n = Math.min(SCOUTS_PER_SESSION, s.subagents, SCOUTS_MAX - total);
      total += n;
      for (let index = 0; index < n; index++) wanted.set(`${key(s)}#${index}`, { owner: key(s), index });
    }
    for (const [id, scout] of this.scouts) {
      if (wanted.has(id) || scout.leaving) continue;
      scout.leaving = true;
      scout.bird.leave(now);
    }
    for (const [id, { owner, index }] of wanted) {
      if (this.scouts.get(id)?.leaving === false) continue;
      const set = speciesSet(SCOUT_SPECIES[hashOf(id) % SCOUT_SPECIES.length]);
      const bird = new Bird(set, this.perch(this.anchors.get(owner) ?? { x: WIDTH / 2, y: 22, scale: 1 }, set));
      this.scouts.set(id, { bird, set, owner, index, leaving: false });
      sent = true;
    }
    return sent;
  }

  place(anchors: Map<string, SkyPerch>, box: SkyBox): void {
    this.anchors = anchors;
    this.box = box;
    const board = this.boardRect(box);
    this.shields = (box.cards ?? []).filter((c) => c === board || c.decision);
    const now = Clock.now();
    for (const [id, f] of this.birds) {
      const at = anchors.get(id);
      if (at) {
        f.scale = at.scale;
        f.bird.movePerch(this.perch(at, f.set), now);
      }
    }
    // A visitor heads off past the island's edge as it is now, not as it was when it came.
    this.visitor?.bird.movePerch(this.visitorPerch(this.visitor.set), now);
    // Scouts follow their session's perch and the island's edges too, and fold away with it.
    for (const scout of this.scouts.values()) {
      const at = anchors.get(scout.owner);
      if (at) scout.bird.movePerch(this.perch(at, scout.set), now);
    }
    // place() runs on every frame of a layout change: draw only when a scout was just sent out.
    if (this.updateScouts(now)) this.draw();
  }

  /** Which of the box's cards is a connector's card (render.ts measures them all alike). */
  private boardRect(box: SkyBox): NonNullable<SkyBox["cards"]>[number] | null {
    const el = box.cards?.length ? this.canvas.parentElement?.querySelector(".board") : null;
    if (!el) return null;
    const r = el.getBoundingClientRect(), sky = this.canvas.getBoundingClientRect();
    return box.cards!.find((c) => Math.abs(c.left - (r.left - sky.left)) < 1 && Math.abs(c.top - (r.top - sky.top)) < 1) ?? null;
  }

  private perch(at: SkyPerch, set: SpriteSet): Perch {
    // Take-offs and arrivals turn at the island's own edges, not the screen's.
    const height = perchOf(set);
    return { x: at.x - 10, wireY: at.y + height - 6,
      height, skyRight: this.box.left + this.box.width, skyTop: this.box.top + 4 };
  }

  private cache(set: SpriteSet): FrameCache {
    let cache = this.caches.get(set);
    if (!cache) this.caches.set(set, (cache = new FrameCache(set)));
    return cache;
  }

  private draw(): void {
    clearTimeout(this.timer);
    const ctx = this.ctx, now = Clock.now();
    // Every bird is clipped to the island: only the box the last frame drew in needs clearing (a
    // pixel wider, for the clip's antialiasing), and nothing when it drew nothing, as a perched
    // flock's once-a-second check does. The whole canvas is several megapixels.
    if (this.painted) {
      const p = this.painted, d = this.dpr;
      ctx.clearRect(Math.floor(p.left * d) - 1, Math.floor(p.top * d) - 1, Math.ceil(p.width * d) + 2, Math.ceil(p.height * d) + 2);
      this.painted = null;
    }
    const calm = this.motion.matches || document.body.classList.contains("still");
    let changed = false, next = 1000;
    if (!this.colors) {
      const css = getComputedStyle(this.canvas);
      this.colors = Object.fromEntries(TINTS.map(tint => [tint, css.getPropertyValue(`--agent-${tint}`).trim()]));
    }
    // Nothing is drawn outside the island, whatever a flight's path.
    const b = this.box;
    const paintBox = { ...b };
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(b.left * this.dpr, b.top * this.dpr, b.width * this.dpr, b.height * this.dpr,
      [0, 0, b.radius * this.dpr, b.radius * this.dpr]);
    ctx.clip();
    // The flock (sessions and scouts) passes behind a connector's card and a decision, never over them.
    ctx.save();
    if (this.shields.length) behind(ctx, this.shields, this.canvas, this.dpr);
    for (const [id, f] of this.birds) {
      if (calm) {
        if (f.airborne) { f.airborne = false; changed = true; }
        f.bird = new Bird(f.set, this.perch(this.anchors.get(id) ?? { x: 360, y: 22, scale: 1 }, f.set));
        continue;
      }
      if (!this.active) continue;
      if (f.leaving && f.bird.gone(now)) { this.birds.delete(id); changed = true; continue; }
      if (f.idleAt !== null) f.flyAt ??= f.idleAt + Math.max(restAfter(f.session), FIRST_FLIGHT_MS);
      if (!f.leaving && f.landAt !== undefined && now >= f.landAt && f.bird.isSoaring()) {
        // Its laps flown: back to the wire, where the scene puts it to sleep, until the next flight.
        f.bird.want("idle", now);
        f.landingAt = now;
        f.landAt = undefined;
        f.flyAt = now + flyEvery(f.hash);
      } else if (!f.leaving && f.idleAt !== null && ((!f.airborne && now >= f.flyAt!) || f.bird.isSoaring())) {
        const hash = f.hash;
        // Its species may have changed while it was up (it became king): take off as the new one.
        const set = speciesOf(id);
        if (!f.airborne && set !== f.set) {
          f.set = set;
          f.bird = new Bird(set, this.perch(this.anchors.get(id) ?? { x: WIDTH / 2, y: 22, scale: 1 }, set));
        }
        // Circle inside the island: separate phases and nested orbits keep an idle flock from
        // moving in lockstep. A folded island is a thin band, so its orbit is a flat oval; each
        // species keeps its height there too, so the pill's birds never fly through one another.
        const rx = Math.max(20, b.width / 2 - MARGIN - 20 - hash % 5 * 16);
        const ry = Math.max(0, b.height / 2 - MARGIN - 8);
        const floor = -floorOf(f.session.species) * Math.min(14, Math.max(4, b.height * 0.12));
        let thermal: Thermal = { cx: b.left + b.width / 2, cy: b.top + b.height / 2 - 8 + floor + (ry ? hash % 3 * 4 - 4 : 0),
          rx, ry, lapMs: (9000 + hash % 4 * 700) * behaviorOf(f.session.species).lap, phase: hash % 360 * Math.PI / 180, flourish: flourish(f.set, hash, b) };
        if (!f.airborne) {
          // A social bird taking off while another circles joins its thermal: the same lap, a
          // little behind it, at its own height (vultures find thermals by watching each other).
          const found = behaviorOf(f.session.species).follows
            ? [...this.birds.entries()].find(([, o]) => o !== f && o.airborne && !o.leaving && o.thermal && o.bird.isSoaring())
            : undefined;
          const lead = found?.[1];
          f.follows = !!lead;
          f.leader = found?.[0];
          if (lead?.thermal) {
            const at = lead.thermal.phase + (now - lead.takeoffAt) / lead.thermal.lapMs * Math.PI * 2;
            thermal = { ...thermal, cx: lead.thermal.cx, rx: lead.thermal.rx, ry: lead.thermal.ry, lapMs: lead.thermal.lapMs, phase: at - TRAIL };
          }
        } else if (f.follows && f.thermal) {
          // Still trailing: the lap it joined, in the island as it is now. Its leader's circle while
          // that one is up (the island opened or folded since), its own once the leader has landed.
          const lead = f.leader ? this.birds.get(f.leader) : undefined;
          const shape = lead?.airborne && !lead.leaving && lead.thermal ? lead.thermal : thermal;
          thermal = { ...thermal, rx: shape.rx, ry: shape.ry, lapMs: f.thermal.lapMs, phase: f.thermal.phase };
        }
        f.thermal = thermal;
        f.bird.soar(thermal, now);
        if (!f.airborne) {
          f.airborne = true; f.landingAt = null; f.takeoffAt = now; f.launchScale = f.scale; changed = true;
          f.landAt = now + thermal.lapMs * SORTIE_LAPS;
        }
      }
      if (!f.airborne) continue;
      const shot = f.bird.shot(now);
      if (!f.bird.isFlying()) { f.airborne = false; changed = true; continue; }
      const landing = f.landingAt === null ? 0 : Math.min(1, (now - f.landingAt) / 600);
      const launch = Math.min(1, (now - f.takeoffAt) / 1800);
      const scale = f.landingAt === null ? f.launchScale + (1 - f.launchScale) * launch : 1 + (f.scale - 1) * landing;
      const flying = shot.frame.layers.length === 1;
      const cx = flying ? frameWidth(f.set, shot.frame) / 2 : 10, cy = flying ? 8 : 6;
      ctx.save();
      ctx.translate((shot.x + cx) * this.dpr, (shot.y + cy) * this.dpr);
      ctx.scale(scale, scale);
      const accent = this.colors[tintOf(f.session)] || this.colors.other;
      this.cache(f.set).drawShot(ctx, { ...shot, x: -cx, y: -cy }, this.dpr, accent ? this.accentOf(accent) : undefined);
      this.painted = paintBox;
      ctx.restore();
      next = Math.min(next, f.bird.nextChange(now));
    }
    for (const [id, scout] of this.scouts) {
      // No scouts with less motion: they would only stand in for the subagents count.
      if (calm) { this.scouts.delete(id); continue; }
      if (!this.active) continue;
      if (scout.leaving && scout.bird.gone(now)) { this.scouts.delete(id); continue; }
      if (!scout.leaving) {
        // Low and beside its session's bird (the lap starts past the bird, not over it), each scout
        // on its own small lap.
        const at = this.anchors.get(scout.owner) ?? { x: WIDTH / 2, y: 22, scale: 1 };
        const hash = hashOf(id), rx = 22 + scout.index * 10;
        scout.bird.soar({ cx: Math.min(at.x + 12 + rx, b.left + b.width - rx - MARGIN), cy: b.top + b.height - 16, rx,
          ry: b.height > 80 ? 6 : 0, lapMs: 4200 + hash % 5 * 300, phase: scout.index * 2.1 + hash % 360 * Math.PI / 180 }, now);
      }
      this.cache(scout.set).drawShot(ctx, scout.bird.shot(now), this.dpr);
      this.painted = paintBox;
      next = Math.min(next, scout.bird.nextChange(now));
    }
    ctx.restore();
    next = Math.min(next, this.drawVisitor(ctx, now, calm));
    ctx.restore();
    if (changed) this.changed();
    if (this.active && !calm && (this.birds.size || this.scouts.size || this.visitor)) this.timer = window.setTimeout(() => this.draw(), next);
  }

  /** Brings in a visitor when one is due, and draws it; returns when it next changes. */
  private drawVisitor(ctx: CanvasRenderingContext2D, now: number, calm: boolean): number {
    if (calm) this.visitor = null;
    if (calm || !this.active) return Infinity;
    // A visible sky draws at least once a second, so a visit more than two seconds overdue was due
    // while nobody could see it (hidden, reduced motion): it is skipped, not made up the moment the
    // island shows again.
    const due = this.nextVisit !== null && now >= this.nextVisit;
    if (due) {
      const missed = now - this.nextVisit! > 2000;
      this.scheduleVisit(now);
      // No sun, no thermal: a visitor rides one only by day.
      if (!missed && this.visitors && dayPart() === "day") this.spawn();
    }
    const v = this.visitor;
    if (!v) return Infinity;
    if (v.leaving && v.bird.gone(now)) {
      this.visitor = null;
      return Infinity;
    }
    v.leaveAt ??= now + VISIT_LAP_MS;
    if (!v.leaving && now >= v.leaveAt) {
      v.leaving = true;
      v.bird.leave(now);
    }
    if (!v.leaving) {
      // One wide lap of the island's thermal, above the flock's highest (a high species' height).
      const b = this.box;
      v.bird.soar({ cx: b.left + b.width / 2, cy: b.top + Math.max(10, b.height / 2 - 26 - Math.min(14, Math.max(4, b.height * 0.12))), rx: Math.max(30, b.width / 2 - MARGIN - 30),
        ry: Math.max(0, b.height / 2 - MARGIN - 4), lapMs: VISIT_LAP_MS, phase: 0 }, now);
    }
    // Clipped out of the cards (even-odd: the canvas minus each card), so it flies behind them.
    // The cards must not overlap, or an overlap cuts back in (render.ts leaves out a fading card).
    const d = this.dpr, cards = this.box.cards ?? [];
    ctx.save();
    if (cards.length) behind(ctx, cards, this.canvas, d);
    this.cache(v.set).drawShot(ctx, v.bird.shot(now), d);
    this.painted = { ...this.box };
    ctx.restore();
    return v.bird.nextChange(now);
  }
}

/** Clips the canvas minus each card (even-odd), so what is drawn next passes behind them. */
function behind(ctx: CanvasRenderingContext2D, cards: NonNullable<SkyBox["cards"]>, canvas: HTMLCanvasElement, d: number): void {
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, canvas.height);
  for (const c of cards) ctx.roundRect(c.left * d, c.top * d, c.width * d, c.height * d, c.radius * d);
  ctx.clip("evenodd");
}
