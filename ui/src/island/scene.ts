// Birds on a wire, in one canvas: Zeca (the focused session) and the vults (the other sessions).
// The island has three: the compact pill (everyone on one wire), the focus card (Zeca alone, on
// his piece of wire) and Quick's habitat (every other session on one wire). Birds arrive by
// flying in and leave by flying off where there is room; idle ones doze. A scene redraws only when
// a frame changes, and not at all while it is off screen. The shared sky owns idle flights. Timers,
// not requestAnimationFrame: WebKit pauses rAF while it believes the layer-shell surface is hidden.
import { TINTS, tintOf, type Tint } from "../agent-tint";
import { pixelRatio, watchPixelRatio } from "../pixel-ratio";
import { Clock } from "../clock";
import type { SessionView } from "../bridge";
import { isLocal, sessionKey } from "../session-key";
import { Bird, type Shot } from "../character/director";
import { FrameCache, fineBox, frameAt, type Clip, type Frame, type SpriteSet } from "../character/sprites";
import { perchOf } from "../character/zeca";
import { BandColors, groundOf } from "../character/edge";
import { clipFor, emoteFor } from "./behavior";
import { perchedSignature } from "../character/flock";
import { behaviorOf, fidgetDelay, gestureOf, temperOf } from "../character/flock/temper";
import { ZecaReactions, reactionEmoteClip, type GazeDirection, type ReactionKind } from "../character/reactions";

/** A bird reacts to the pointer coming over it at most this often. */
const NOTICED_EVERY_MS = 8_000;
/** And to being petted (the pointer resting on it), at most this often, as Zeca preens. */
const PETTED_EVERY_MS = 6_000;
/** Two neighbors look at each other this long; the wire watches a newcomer land this long. */
const GLANCE_MS = 1_400;
const WATCH_ARRIVAL_MS = 2_400;
/** A threat due for a newcomer still flying in looks again this soon. */
const LANDING_WAIT_MS = 300;
import { jitter, speciesOf, zecaSet, zecaSpecies } from "./flock";
import { dayPart } from "./daypart";

/** The clips a human must see: they never wait behind a stretch. */
const URGENT_CLIPS = new Set(["approval", "question", "fail"]);

import { BIRD_W, onScreen, zoomed, type SceneLayout } from "./scene-layouts";

export {
  BIRD_W,
  COMPACT_H,
  COMPACT_SCENE,
  COMPACT_W,
  compactAt,
  FOCUS_H,
  FOCUS_SCENE,
  FOCUS_W,
  HABITAT_COLUMN,
  HABITAT_H,
  HABITAT_PLACES,
  HABITAT_SCENE,
  HABITAT_W,
  NEST_HABITAT_H,
  NEST_HABITAT_SCENE,
  NEST_HABITAT_W,
  NEST_HABITAT_WIRE,
  type SceneLayout,
} from "./scene-layouts";

/** No flights when the user asked for less motion (or the lab takes a still). */
const calm = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
  document.body.classList.contains("still");
/** Zeca alone plays his signature this long after he starts resting, then this often. */
const SIGNATURE_FIRST_MS = 20_000;
const SIGNATURE_EVERY_MS = 60_000;
/** Where there is no sky (or no motion), an idle bird dozes off after this long. */
const NAP_MS = 90_000;
/** At night the flock sleeps on the wire: a resting bird nods off soon. */
const NIGHT_NAP_MS = 8_000;

interface Flock {
  bird: Bird;
  /** Its species' sprites. */
  set: SpriteSet;
  /** Its session's key ("zeca" for Zeca): its place in the thermal comes from it. */
  key: string;
  agent: SessionView["agent"];
  clip: string;
  /** When it started idling, for the nap or the soaring. */
  idleSince: number | null;
  /** Back from soaring, dozing: it stays down until it has work. */
  roosting: boolean;
  /** The mark over its head for its state, if any. */
  emote: string | null;
  inSky?: boolean;
  /** Zeca on an empty wire (not in the chat): he plays his signature now and then. */
  alone?: boolean;
  /** When a resting bird's next signature is due (only Zeca alone plays it). */
  signatureAt?: number;
  /** A session's bird: its species, whose temper sets its naps and what it does on its own. */
  species?: string;
  /** Its band's color: its agent, or the other tool it is by name (`agent-tint.ts`). */
  tint?: Tint;
  /** Its session runs on another machine (a WSL distro): a small dot by its feet says so. */
  remote?: boolean;
  /** A session's bird idle on the wire: when it next does something of its own, and how many
   *  it has done since it started resting. */
  fidgetAt?: number;
  fidgets?: number;
  /** When it last reacted to the pointer coming over it, and to the pointer resting on it. */
  noticedAt?: number;
  pettedAt?: number;
  /** Looking at a neighbor until then (`glance`, a newcomer landing). */
  glanceUntil?: number;
  /** Its next thing of its own, when something made it due (a newcomer landing by a regal bird). */
  nextGesture?: string;
}

/** Milliseconds until a looping clip shows its next frame. */
function untilNextFrame(clip: Clip, t: number): number {
  const total = clip.frames.reduce((a, f) => a + f.ms, 0);
  let left = t % total;
  for (const f of clip.frames) {
    if (left < f.ms) return Math.max(16, f.ms - left);
    left -= f.ms;
  }
  return 100;
}

/** How far a frame's parts reach, in cells. */
function extent(set: SpriteSet, frame: Frame): { w: number; h: number } {
  let w = 0;
  let h = 0;
  for (const [part, x, y] of frame.layers) {
    const grid = set.parts[part] ?? [];
    w = Math.max(w, x + Math.max(0, ...grid.map((r) => r.length)));
    h = Math.max(h, y + grid.length);
  }
  return { w, h };
}

type Vult = Flock & { slot: number; leaving: boolean };

export class Scene {
  readonly canvas = document.createElement("canvas");
  private readonly ctx: CanvasRenderingContext2D;
  private dpr = pixelRatio();
  private readonly layout: SceneLayout;
  private zeca: Flock | null = null;
  /** Called when the hovered session bird changes on the wire. */
  onHoverSession?: (key: string | null) => void;
  /** The session whose bird the pointer is over (`hover`). */
  private hovered: string | null = null;
  /** The session highlighted externally (e.g. hovering its `.session-card`). */
  private highlighted: string | null = null;
  private readonly zecaReactions = new ZecaReactions({ now: () => Clock.now(), reducedMotion: calm });
  /** The session in front at the last update, if any. */
  private frontKey: string | null = null;
  private readonly vults = new Map<string, Vult>();
  private timer: number | undefined;
  /** One frame cache per species: frames are cached by object, and each set has its own. */
  private readonly caches = new Map<SpriteSet, FrameCache>();
  /** Cached between theme changes; style reads on every frame are expensive. */
  private colors: ({ wire: string; remote: string; mark?: string; ground: string | null } & Record<Tint, string>) | null = null;
  private readonly accents = new BandColors();
  /** Off screen: birds still follow their sessions, but nothing is drawn. */
  private active = true;

  /**
   * `zoom`: the CSS zoom of the page part it sits in (the open island's). The scene then works in
   * screen pixels: its places and wire grow with the zoom, its canvas shrinks by it, and the birds
   * stay drawn in whole pixels at their own size, crisp.
   */
  constructor(
    layout: SceneLayout,
    private readonly hidden: (key: string) => boolean = () => false,
    private readonly zoom = 1,
  ) {
    this.layout = onScreen(layout, zoom);
    this.canvas.className = "scene";
    this.ctx = this.canvas.getContext("2d")!;
    this.size(this.layout.height);
    watchPixelRatio(ratio => {
      if (ratio === this.dpr) return;
      this.dpr = ratio;
      this.caches.clear();
      this.size(this.layout.height);
      if (this.active) this.refresh();
    });
    window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => this.refresh());
    document.addEventListener("themechange", () => {
      this.colors = null;
      if (this.active) this.draw();
    });
  }

  private get top(): number { return this.layout.headroom ?? 0; } // headroom: the layout's rows shift down by it
  private size(rows: number): void {
    const height = rows + this.top;
    [this.canvas.width, this.canvas.height] = [this.layout.width * this.dpr, height * this.dpr];
    Object.assign(this.canvas.style, { width: `${this.layout.width / this.zoom}px`, height: `${height / this.zoom}px`,
      marginTop: this.top ? `${-this.top / this.zoom}px` : "", pointerEvents: this.top ? "none" : "" }); // headroom over what is above
  }

  /** A new width and places (the Nest's pane was resized, or its columns changed): `max` birds at
   *  `at`. Each bird moves to its new place as it is: no one flies in, wakes or starts over. */
  resize(width: number, max: number, at: SceneLayout["vults"]["at"]): void {
    width = Math.round(width * this.zoom);
    at = zoomed(at, this.zoom);
    this.layout.width = width;
    this.layout.vults = { ...this.layout.vults, max, at };
    this.size(this.layout.height);
    const { scale } = this.layout.vults;
    // The perched birds take places 0 to n-1 in their order: after one left, a scene that keeps
    // places (no reflow) would otherwise keep a gap, and `at` for n birds puts the last past the end.
    [...this.vults.values()].filter((v) => !v.leaving).sort((a, b) => a.slot - b.slot).forEach((v, i) => (v.slot = i));
    for (const v of this.vults.values()) v.bird.resettle(at(v.slot).x / scale, width / scale);
    this.schedule(0);
  }

  /** The flock is already there: the next update that has sessions puts them on their perches
   *  instead of flying them in (a window that opens onto running sessions). */
  settle(): void {
    this.settling = true;
  }
  private settling = false;

  /** Starts or stops drawing; clips are timed by the clock, so they pick up where they are. */
  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    if (!on) this.zecaReactions.reset();
    this.schedule(on ? 0 : null);
  }

  /** Highlights a session's bird on the wire (subtle wake/glance) without moving hit targets. */
  setHighlightedSession(key: string | null): void {
    if (key === this.highlighted) return;
    const now = Clock.now();
    const before = this.highlighted;
    this.highlighted = key;
    let changed = false;
    if (before && before !== this.hovered) {
      const prev = this.vults.get(before);
      if (prev && !prev.leaving && prev.glanceUntil === undefined) changed = prev.bird.lookAt(null, now) || changed;
    }
    if (key) {
      const next = this.vults.get(key);
      if (next && !next.leaving) {
        if (next.roosting && !calm() && next.clip === "idle" && next.bird.react("wake", now)) {
          next.roosting = false;
          next.idleSince = now;
          next.bird.want("idle", now);
          changed = true;
        } else if (!next.roosting) {
          changed = next.bird.lookAt("front", now) || changed;
        }
      }
    }
    if (changed || this.active) this.schedule(0);
  }

  highlightedSession(): string | null {
    return this.highlighted;
  }

  /** Where each perched bird is, in CSS pixels. The front spot's key is "zeca", whoever sits there. */
  slots(): { key: string; x: number; width: number }[] {
    const { zeca, vults } = this.layout;
    const out = [];
    if (this.zeca && zeca)
      out.push({ key: "zeca", x: zeca.x, width: BIRD_W * zeca.scale });
    for (const [k, v] of this.vults) {
      if (!v.leaving)
        out.push({
          key: k,
          x: vults.at(v.slot).x,
          width: BIRD_W * vults.scale,
        });
    }
    return out;
  }

  refresh(): void { this.schedule(0); }

  private cache(set: SpriteSet): FrameCache {
    let cache = this.caches.get(set);
    if (!cache) this.caches.set(set, (cache = new FrameCache(set)));
    return cache;
  }

  anchors(): { key: string; x: number; y: number; scale: number }[] {
    const { zeca, vults } = this.layout;
    const out = [];
    if (this.zeca && zeca) out.push({ key: this.zeca.key,
      x: zeca.x + 10 * zeca.scale, y: this.top + zeca.wire - (perchOf(this.zeca.set) - 6) * zeca.scale, scale: zeca.scale });
    for (const [key, v] of this.vults) {
      if (v.leaving) continue;
      const at = vults.at(v.slot);
      out.push({ key, x: at.x + 10 * vults.scale,
        y: this.top + at.wire - (perchOf(v.set) - 6) * vults.scale, scale: vults.scale });
    }
    return out;
  }

  /**
   * `sessions` in their order on the wire; `focus` sits on the front spot (when this scene has
   * one) with its own bird, the rest are vults. `talking` puts Zeca on the wire with no session (the chat, an empty wire).
   */
  update(
    sessions: SessionView[],
    focus: SessionView | null,
    talking: { clip: string; agent: SessionView["agent"]; alone?: boolean; immediate?: boolean; set?: SpriteSet } | null = null,
  ): void {
    const now = Clock.now();
    const { width, zeca, vults, skyTop, flights, reflow } = this.layout;
    const fly = flights && !calm() && !this.settling;
    if (sessions.length) this.settling = false;

    if (zeca) {
      const who = focus ?? talking;
      if (!who) this.zeca = null;
      else {
        // The front session keeps its own bird; Zeca sits here only with no session.
        const set = focus ? speciesOf(key(focus)) : talking?.set ?? zecaSet();
        const whose = focus ? key(focus) : "zeca";
        if (!this.zeca || this.zeca.key !== whose || this.zeca.set !== set) {
          const bird = new Bird(set, {
            x: zeca.x / zeca.scale,
            wireY: zeca.wire / zeca.scale,
            height: perchOf(set),
            skyRight: width / zeca.scale,
            skyTop: 0,
          });
          // A new species for the same Zeca (picked in the settings) changes in place: no fly-in.
          if (fly && this.zeca?.key !== whose) bird.arrive(now);
          this.zeca = { bird, set, key: whose, agent: who.agent, clip: "", idleSince: null, roosting: false, emote: null };
        }
        // Only the empty wire's Zeca does his own thing; in the chat he answers you.
        this.zeca.alone = !focus && !!talking?.alone;
        // Its temper too: the front session's species, or Zeca's own.
        this.zeca.species = focus ? focus.species : zecaSpecies();
        this.zeca.agent = who.agent;
        this.zeca.tint = focus ? tintOf(focus) : undefined;
        this.want(this.zeca, focus ? clipFor(focus) : talking!.clip, now, !focus && !!talking?.immediate);
        this.zeca.emote = focus ? emoteFor(focus) : talkingEmote(talking!.clip);
      }
    }

    // The front bird of the last update: on the wire now, it moved there, it did not arrive.
    const wasFront = this.frontKey;
    this.frontKey = focus ? key(focus) : null;
    const others = sessions.filter((s) => s !== focus).slice(0, vults.max);
    const present = new Set(others.map(key));
    for (const [k, v] of this.vults) {
      if (present.has(k) || v.leaving) continue;
      v.leaving = true;
      if (fly) v.bird.leave(now);
      else this.vults.delete(k);
    }
    const arriving: number[] = [];
    others.forEach((s, index) => {
      const k = key(s);
      const set = speciesOf(k);
      let v = this.vults.get(k);
      const slot = reflow ? index : v && !v.leaving ? v.slot : this.freeSlot();
      if (!v || v.leaving || v.slot !== slot || v.set !== set) {
        const at = vults.at(slot);
        const bird = new Bird(set, {
          x: at.x / vults.scale,
          wireY: at.wire / vults.scale,
          height: perchOf(set),
          skyRight: width / vults.scale,
          skyTop,
        });
        // A moving session keeps its place; only a new one flies in.
        if (fly && !v) {
          bird.arrive(now);
          if (k !== wasFront) arriving.push(slot);
        }
        v = {
          bird,
          set,
          agent: s.agent,
          clip: "",
          idleSince: null,
          key: k,
          roosting: false,
          emote: null,
          slot,
          leaving: false,
        };
        this.vults.set(k, v);
      }
      v.agent = s.agent;
      v.tint = tintOf(s);
      v.remote = !isLocal(s.machine);
      v.species = s.species;
      this.want(v, clipFor(s), now);
      v.emote = emoteFor(s);
    });
    // The wire watches a newcomer fly in: its neighbors turn their heads to it.
    if (!calm()) for (const slot of arriving) for (const n of this.vults.values()) {
      if (n.leaving || Math.abs(n.slot - slot) !== 1 || !this.idleHere(n)) continue;
      this.glanceAt(n, slot < n.slot ? "left" : "right", now, WATCH_ARRIVAL_MS);
      // A regal bird does not share its perch quietly: once the newcomer on its right has landed,
      // it threatens it.
      if (slot === n.slot + 1 && n.fidgetAt !== undefined && temperOf(n.species) === "regal") {
        n.nextGesture = "squabble";
        n.fidgetAt = now + WATCH_ARRIVAL_MS + 200;
      }
    }
    this.schedule(0);
  }

  /** A bird looks to a side for `ms`, unless asleep or the pointer holds its look. */
  private glanceAt(v: Flock, side: "left" | "right", now: number, ms: number): void {
    if (v.roosting || v.key === this.hovered) return;
    if (v.bird.lookAt(side, now)) v.glanceUntil = now + ms;
  }

  private want(f: Flock, clip: string, now: number, immediate = false): void {
    if (clip === f.clip) return;
    const asleep = f.roosting;
    f.clip = clip;
    f.idleSince = clip === "idle" ? now : null;
    f.signatureAt = clip === "idle" ? now + SIGNATURE_FIRST_MS : undefined;
    f.fidgets = 0;
    f.fidgetAt = clip === "idle" && f.key !== "zeca" ? now + fidgetDelay(f.species, f.key, 0) : undefined;
    // What was due or held for the old state goes with it: no late threat, no stuck glance.
    f.nextGesture = undefined;
    if (f.glanceUntil !== undefined) {
      f.glanceUntil = undefined;
      f.bird.lookAt(null, now);
    }
    f.roosting = false;
    if (immediate) {
      // Confirmed voice transitions must stop the old speaking pose, including when returning idle.
      f.bird.perchNow(clip, now);
      return;
    }
    if (clip === "swallow" && f.set.clips.fed) {
      // The swallow, then the crop full and going down while he rests: Zeca has eaten the file.
      // Anything he does next (thinking, listening, another file) cuts the crop short.
      f.bird.want("idle", now);
      if (f.bird.react("fed", now, true)) return;
    }
    // An active conversation must not wait behind a greeting or a cosmetic reaction.
    if (f.key === "zeca" && !f.alone && clip !== "idle") {
      f.bird.perchNow(clip, now);
      return;
    }
    // Work wakes a sleeping bird: it opens an eye and stretches first, then works (a web sortie
    // takes off after it). A card that needs the user cuts in at once.
    if (asleep && clip !== "idle" && clip !== "sleep" && !URGENT_CLIPS.has(clip) && !calm()) f.bird.react("wake", now);
    // A soaring bird glides down to its perch first.
    f.bird.want(clip, now);
  }

  /** The clip a bird plays now, by its session's key ("zeca" for Zeca alone); the tests watch it. */
  playing(k: string): string | null {
    const f = this.zeca?.key === k ? this.zeca : this.vults.get(k);
    return f ? f.bird.playing(Clock.now()) : null;
  }

  /** Zeca's perched body, in CSS pixels within the canvas; null when he is not here. */
  /** Zeca himself is on the front spot (no session in front). */
  zecaPerched(): boolean {
    return this.zeca?.key === "zeca";
  }

  zecaBox(): { x: number; y: number; w: number; h: number } | null {
    const z = this.layout.zeca;
    if (!this.zeca || !z) return null;
    const h = (perchOf(this.zeca.set) + 3) * z.scale;
    return { x: z.x, y: this.top + z.wire - h + 3 * z.scale, w: BIRD_W * z.scale, h };
  }

  /** The vult under the pointer looks at you; `null` lets them all be. A dozing one stays asleep,
   *  and one in the air is the sky's to call down (`Sky.call`). */
  hover(k: string | null): void {
    const now = Clock.now();
    let changed = false;
    const before = this.hovered;
    const entered = k !== before;
    this.hovered = k;
    // The wire's birds by their keys, and the front one by its spot's ("zeca"), whoever sits there.
    const birds: [string, Flock][] = [...this.vults.values()].filter((v) => !v.leaving).map((v) => [v.key, v]);
    if (this.zeca) birds.push(["zeca", this.zeca]);
    for (const [spot, v] of birds) {
      const over = (spot === k || spot === this.highlighted) && !v.roosting;
      // Zeca on his own wire only looks at you (his clicks and preens are his own); a session's
      // bird does as its temper says: a condor does not even look.
      const zeca = v.key === "zeca";
      const noticed = zeca ? { look: true, clip: null } : behaviorOf(v.species).noticed;
      if (over) changed = v.bird.lookAt(noticed.look ? "front" : null, now) || changed;
      // Only the bird the pointer left looks away: a glance between neighbors goes on.
      else if (spot === before && v.glanceUntil === undefined) changed = v.bird.lookAt(null, now) || changed;
      // Coming over it, once in a while: a timid one starts, a restless one fusses, a bold one
      // shows off. Only idle on the wire and in sight (not working, up in the sky, or over a card),
      // never with less motion.
      if (spot === k && !v.roosting && entered && noticed.clip && !calm() && this.idleHere(v) && now - (v.noticedAt ?? -Infinity) >= NOTICED_EVERY_MS) {
        let clip = noticed.clip;
        if (clip === "signature" && !perchedSignature(v.set)) clip = "preen";
        if (v.bird.react(clip, now)) {
          v.noticedAt = now;
          changed = true;
        }
      }
    }
    if (entered) this.onHoverSession?.(k);
    if (changed) this.schedule(0);
  }

  /** Idle on its perch, in sight: where a bird may do something of its own or for the pointer. */
  private idleHere(f: Flock): boolean {
    // Still flying in (an arrival takes a few seconds) is not on the wire yet.
    return f.clip === "idle" && !f.roosting && !this.hidden(f.key) && !f.bird.isFlying();
  }

  /** The pointer has rested on a session's bird a while: petted, it preens (a condor nods off).
   *  Once in a while, never with less motion, never over work, flight or a card. */
  pet(k: string): boolean {
    // The front spot ("zeca") is Zeca or the session in front.
    const v: Flock | undefined = k === "zeca" ? this.zeca ?? undefined : this.vults.get(k);
    const now = Clock.now();
    if (!v || (v as Vult).leaving || !this.active || calm() || this.hidden(v.key) || now - (v.pettedAt ?? -Infinity) < PETTED_EVERY_MS) return false;
    // Asleep, a pet wakes it: an eye opens, a stretch, and it rests awake (night puts it back to
    // sleep in a moment, as any resting bird).
    if (v.roosting) {
      if (v.clip !== "idle" || !v.bird.react("wake", now)) return false;
      v.roosting = false;
      v.idleSince = now;
      v.bird.want("idle", now);
      v.pettedAt = now;
      this.schedule(0);
      return true;
    }
    if (!this.idleHere(v)) return false;
    const petted = v.key === "zeca" ? "preen" : behaviorOf(v.species).petted;
    if (petted === "doze") {
      // A condor nods off under your hand, and stays asleep until work comes.
      v.bird.want("sleep", now);
      if (!v.bird.react("doze", now)) return false;
      v.roosting = true;
    } else if (!v.bird.react(petted, now)) return false;
    v.pettedAt = now;
    this.schedule(0);
    return true;
  }

  /** Updates Zeca's pointer gaze target (delayed ~140ms) and hover-heart dwell state. */
  setZecaPointer(dir: GazeDirection | null, hovering = dir === "center"): void {
    const now = Clock.now();
    this.zecaReactions.setPointer(dir, now);
    this.zecaReactions.setHovering(hovering, now);
    this.schedule(0);
  }

  /** Handles a click on Zeca's sprite (1 -> annoyed ruffle, 3 within 1.7s -> dizzy). */
  clickZeca(): ReactionKind | null {
    if (!this.zeca || this.zeca.key !== "zeca" || calm()) return null;
    const now = Clock.now();
    const kind = this.zecaReactions.onClick(now);
    if (kind === "annoyed") this.zeca.bird.react("threat", now) || this.zeca.bird.react("startle", now);
    else if (kind === "dizzy") this.zeca.bird.react("fail", now);
    if (kind) this.schedule(0);
    return kind;
  }

  zecaReactionState(now = Clock.now()) {
    return this.zecaReactions.step(now);
  }

  /** Where Zeca looks while resting (the pointer's side, or at you). */
  lookAt(look: "left" | "right" | "front" | null): void {
    if (this.zeca?.key === "zeca") {
      this.setZecaPointer(look === "front" ? "center" : look, false);
      return;
    }
    if (this.zeca?.bird.lookAt(look, Clock.now())) this.schedule(0);
  }

  /** Zeca plays a clip once (a startle, a preen); false when he can't now. */
  react(name: string): boolean {
    const ok = this.zeca?.bird.react(name, Clock.now()) ?? false;
    if (ok) this.schedule(0);
    return ok;
  }

  /** Zeca comes down onto his perch from above, then plays `then`. */
  dropIn(then: string | null): void {
    if (!this.zeca || calm()) return;
    this.zeca.bird.dropIn(Clock.now(), then);
    this.schedule(0);
  }

  /**
   * Draws the mark over a bird's head for its state, centred over whatever head pose it is in
   * (in flight there is no head layer: no mark). Returns when it next changes.
   */
  private emote(f: Flock, shot: Shot, scale: number, now: number, top = -Infinity, extraEmote: string | null = null, room?: number): number {
    const name = f.roosting ? "sleep" : (f.emote ?? extraEmote);
    const clip = name && this.layout.emotes ? (f.set.emotes?.[name] ?? reactionEmoteClip(f.set, name)) : undefined;
    // Asleep the head is turned back onto the back, its own part: the mark sits over its crown.
    const head = shot.frame.layers.find(([part]) => part.startsWith("head") || part === "sleep_head" || /^f\d+$/.test(part));
    if (!clip || !head || shot.flip) return Infinity;
    const mark = frameAt(clip, now);
    const size = extent(f.set, mark);
    // A warrior drawn finer than its cells: the mark goes over the drawing shown, not the cells.
    const fine = fineBox(f.set, shot.frame, scale * this.dpr, room);
    const headX = fine ? fine.left : head[1], headY = fine ? fine.top : head[2];
    const headW = fine ? fine.w : Math.max(0, ...(f.set.parts[head[0]] ?? []).map((r) => r.length));
    let x = Math.round(shot.x + shot.frame.dx + headX + (headW - size.w) / 2) + 2;
    let y = Math.floor(shot.y + shot.frame.dy + headY) - size.h - 1;
    // No room over the head (a tall bird in a list row, Zeca in a hat): the mark goes beside it.
    if (y < top) {
      // Beside the head, as far as the narrow list canvas allows.
      x = Math.min(shot.x + shot.frame.dx + headX + headW + 1, this.layout.width / scale - size.w);
      y = top;
    }
    this.ctx.globalAlpha = 1;
    this.cache(f.set).draw(this.ctx, mark, x, y, scale * this.dpr);
    return untilNextFrame(clip, now);
  }

  /** An idle session's bird on the wire does something of its own now and then, as its temper
   *  says (a preen, its signature); returns when it next might. Never while it sleeps, flies,
   *  works or waits on the user (`Bird.react` refuses those), nor with less motion. */
  private fidget(v: Flock & Partial<Pick<Vult, "slot" | "leaving">>, now: number, paused: boolean): number {
    if (v.fidgetAt === undefined || v.roosting || paused || v.leaving) return Infinity;
    // A slot missed while the scene was off screen is not played late: it starts over.
    if (now - v.fidgetAt > 1000) {
      v.fidgetAt = now + fidgetDelay(v.species, v.key, v.fidgets ?? 0);
    } else if (now >= v.fidgetAt) {
      const n = v.fidgets ?? 0;
      let gesture = v.nextGesture ?? gestureOf(v.species, n, v.key);
      v.nextGesture = undefined;
      // A signature that needs the air or the ground is not played on the wire.
      if (gesture === "signature" && !perchedSignature(v.set)) gesture = "preen";
      // The front bird has no neighbors on the wire: a glance or a squabble is a preen for it.
      const slot = v.slot;
      if (slot === undefined && (gesture === "glance" || gesture === "squabble")) gesture = "preen";
      if (gesture === "glance") {
        // It and its neighbor on the wire look at each other a moment (none: nothing).
        const side = n % 4 < 2 ? 1 : -1;
        const beside = (d: number) => [...this.vults.values()].find((o) => !o.leaving && o.slot === (slot ?? NaN) + d && this.idleHere(o));
        const near = beside(side) ?? beside(-side);
        if (near && slot !== undefined) {
          this.glanceAt(v, near.slot < slot ? "left" : "right", now, GLANCE_MS);
          this.glanceAt(near, slot < near.slot ? "left" : "right", now, GLANCE_MS);
        }
      } else if (gesture === "squabble") {
        // It faces right: it threatens the neighbor on its right, who answers as its temper says.
        const beside = slot === undefined ? undefined : [...this.vults.values()].find((o) => !o.leaving && o.slot === slot + 1);
        // A newcomer still flying in: the threat waits until it has landed.
        if (beside?.bird.isFlying() && !beside.leaving) {
          v.nextGesture = "squabble";
          v.fidgetAt = now + LANDING_WAIT_MS;
          return LANDING_WAIT_MS;
        }
        const near = beside && this.idleHere(beside) ? beside : undefined;
        if (near && v.bird.react("threat", now)) {
          const answer = behaviorOf(near.species).answers;
          if (answer === "startle") near.bird.react("startle", now);
          else if (answer === "stare") this.glanceAt(near, "left", now, GLANCE_MS);
        }
      } else v.bird.react(gesture, now);
      v.fidgets = n + 1;
      v.fidgetAt = now + fidgetDelay(v.species, v.key, n + 1);
    }
    return Math.max(16, v.fidgetAt - now);
  }

  private freeSlot(): number {
    const used = new Set(
      [...this.vults.values()].filter((v) => !v.leaving).map((v) => v.slot),
    );
    let slot = 0;
    while (used.has(slot)) slot++;
    return slot;
  }

  private schedule(ms: number | null): void {
    window.clearTimeout(this.timer);
    this.timer =
      ms === null || !this.active
        ? undefined
        : window.setTimeout(() => this.draw(), ms);
  }

  private draw(): void {
    this.schedule(null);
    const now = Clock.now();
    const ctx = this.ctx;
    const paused = calm();
    if (!this.colors) {
      const css = getComputedStyle(this.canvas);
      const v = (name: string, fallback: string) =>
        css.getPropertyValue(name).trim() || fallback;
      this.colors = {
        wire: v("--wire", "#3a3a40"),
        remote: v("--fg-dim", "#9aa0aa"),
        mark: v("--mark", "#e2e6da"),
        ground: groundOf(this.canvas),
        ...(Object.fromEntries(TINTS.map((tint) => [tint, v(`--agent-${tint}`, "")])) as Record<Tint, string>),
      };
    }
    const colors = this.colors;
    // Each bird's band in its agent's color; a tool the theme has no color for, "other"'s.
    const accent = (f: Flock) => this.accents.of(f.set, colors[f.tint ?? f.agent] || colors.other, colors.ground);
    const { wire, vults, zeca } = this.layout;
    ctx.setTransform?.(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); if (this.top) ctx.setTransform?.(1, 0, 0, 1, 0, this.top * this.dpr);
    ctx.fillStyle = colors.wire;
    if (wire !== null)
      ctx.fillRect(0, wire * this.dpr, this.canvas.width, this.dpr);
    else {
      for (const v of this.vults.values()) {
        const at = vults.at(v.slot);
        ctx.fillRect(
          (at.x - 3) * this.dpr,
          at.wire * this.dpr,
          (BIRD_W * vults.scale + 6) * this.dpr,
          this.dpr,
        );
      }
    }

    let next = 1000;
    const rest = (f: Flock) => {
      if (paused) {
        f.bird.perchNow(f.clip, now);
        return;
      }
      if (f.idleSince === null || f.roosting) return;
      // Each bird nods off on its own time (±12% by its key), so a resting wire never sleeps in step.
      // Zeca in the chat is talking to you: he naps on the usual time, even at night.
      const night = dayPart() === "night" && !(f.key === "zeca" && !f.alone);
      // By day its temper sets it: a condor dozes soon, a black vulture stays up.
      const nap = (night ? NIGHT_NAP_MS : NAP_MS * behaviorOf(f.species).nap) * jitter(f.key);
      if (now - f.idleSince > nap) {
        // It nods off twice before the head goes onto the back (the doze ends where sleep starts).
        f.bird.want("sleep", now);
        if (!calm()) f.bird.react("doze", now);
        f.roosting = true;
      } else next = Math.min(next, f.idleSince + nap - now + 1);
    };
    const inSky = (f: Flock) => {
      if (this.hidden(f.key)) { f.inSky = true; return true; }
      if (f.inSky) { f.inSky = false; f.roosting = false; f.bird.perchNow(f.clip, now); }
      return false;
    };

    for (const [k, v] of this.vults) {
      if (v.bird.gone(now)) {
        this.vults.delete(k);
        continue;
      }
      if (inSky(v)) continue;
      rest(v);
      next = Math.min(next, this.fidget(v, now, paused));
      if (v.glanceUntil !== undefined) {
        if (now >= v.glanceUntil || v.roosting) {
          v.glanceUntil = undefined;
          if (v.key !== this.hovered && v.key !== this.highlighted) v.bird.lookAt(null, now);
        } else next = Math.min(next, v.glanceUntil - now);
      }
      const s = v.bird.shot(now);
      this.cache(v.set).drawShot(ctx, s, vults.scale * this.dpr, accent(v), (vults.at(v.slot).wire + this.top) / vults.scale);
      if (v.key === this.highlighted && !v.bird.isFlying()) {
        const at = vults.at(v.slot), d = this.dpr;
        ctx.fillStyle = colors.mark ?? colors.wire;
        ctx.fillRect(Math.round((at.x + 2) * d), Math.round(at.wire * d), Math.round((BIRD_W * vults.scale - 4) * d), Math.max(2, Math.round(2 * d)));
      }
      // A distro's session: a small dot on the wire by its feet, so the pill tells it from this
      // computer's (the open island and the Nest also name its machine).
      if (v.remote && !v.bird.isFlying()) {
        const at = vults.at(v.slot), d = this.dpr;
        ctx.fillStyle = colors.remote;
        ctx.fillRect(Math.round((at.x + BIRD_W * vults.scale - 3) * d), Math.round((at.wire - 3) * d), Math.max(2, Math.round(2 * d)), Math.max(2, Math.round(2 * d)));
      }
      next = Math.min(next, this.emote(v, s, vults.scale, paused ? 0 : now, -Infinity, null, (vults.at(v.slot).wire + this.top) / vults.scale));
      next = Math.min(next, v.bird.nextChange(now));
    }
    if (this.zeca && zeca && !inSky(this.zeca)) {
      rest(this.zeca);
      // The front session's bird has its temper too (Zeca on the empty wire keeps his signature).
      if (this.zeca.key !== "zeca") next = Math.min(next, this.fidget(this.zeca, now, paused));
      const z0 = this.zeca;
      const zr = z0.key === "zeca" ? this.zecaReactions.step(now) : null;
      if (zr) {
        z0.bird.lookAt(zr.birdLook, now);
        if (zr.triggeredPose === "preen" && !z0.roosting && !paused) z0.bird.react("preen", now);
        next = Math.min(next, this.zecaReactions.nextChange(now));
      }
      // With nobody on the wire, Zeca is all there is to watch: now and then he does his own thing.
      if (z0.alone && z0.signatureAt !== undefined && !z0.roosting && !calm() && perchedSignature(z0.set)) {
        // A slot missed while the scene was off screen is not played late: it starts over.
        if (now - z0.signatureAt > 1000) z0.signatureAt = now + SIGNATURE_FIRST_MS;
        else if (now >= z0.signatureAt) {
          z0.signatureAt = now + SIGNATURE_EVERY_MS;
          z0.bird.react("signature", now);
        }
        next = Math.min(next, z0.signatureAt - now);
      }
      const z = this.zeca.bird.shot(now, !!zr?.blinking && !z0.roosting && !paused);
      this.cache(this.zeca.set).drawShot(ctx, z, zeca.scale * this.dpr, accent(this.zeca), (zeca.wire + this.top) / zeca.scale);
      // A hat lifts the top of his head: with no room over it, the mark goes beside it.
      next = Math.min(next, this.emote(this.zeca, z, zeca.scale, paused ? 0 : now, 0, zr?.emote ?? null, (zeca.wire + this.top) / zeca.scale));
      next = Math.min(next, this.zeca.bird.nextChange(now));
    }
    ctx.globalAlpha = 1;
    // Nothing on the wire: one clear frame, then rest.
    if (!paused && (this.zeca || this.vults.size)) this.schedule(next);
  }
}

const key = sessionKey;

/** The mark over Zeca in the chat: thinking while it answers, a question while it asks. */
function talkingEmote(clip: string): string | null {
  return clip === "think" ? "think" : clip === "question" ? "ask" : clip === "dance" ? "music" : clip === "sleep" ? "sleep" : null;
}
