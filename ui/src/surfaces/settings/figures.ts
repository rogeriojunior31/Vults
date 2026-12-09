// Live figures for Settings: each card's bird or character breathes in its idle clip and greets
// the pointer resting on it, as Zeca's page does with the species. One timer for every card on the
// page; it stops once none is left in the DOM.
import { CASTS, castNow, type CastEntry, type CastId } from "../../character/casts";
import { FrameCache, frameAt, type Frame, type SpriteSet } from "../../character/sprites";
import { perchOf } from "../../character/zeca";
import { el } from "../../dom";
import { STAGE_ROOM } from "../../island/scene-layouts";
import { t } from "../../i18n";
import { faceCanvas } from "../nest/face";
import { saveSetting } from "./pieces";
import "./figures.css";

interface Live {
  canvas: HTMLCanvasElement;
  /** On the page once: a canvas is built before its card is placed, so only one that left stops. */
  placed?: boolean;
  born: number;
  set: SpriteSet;
  x: number;
  y: number;
  scale: number;
  hoverAt: number | null;
  shown?: Frame;
  cache: FrameCache;
}

const live = new Set<Live>();
let timer = 0;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function paint(l: Live, now: number): void {
  const hello = l.hoverAt !== null ? l.set.clips.hello : undefined;
  const frame = hello ? frameAt(hello, now - l.hoverAt!) : frameAt(l.set.clips.idle, now);
  if (l.shown === frame) return;
  l.shown = frame;
  const c = l.canvas.getContext("2d")!;
  c.clearRect(0, 0, l.canvas.width, l.canvas.height);
  // The island's own drawing: a character from its fine sheet at the size the wire gives it
  // beside a bird drawn at the same scale, never fitted to the card.
  l.cache.draw(c, frame, l.x, l.y, l.scale, false, undefined, STAGE_ROOM);
}

function tick(): void {
  if (document.hidden) return;
  const now = performance.now();
  for (const l of live) {
    if (l.canvas.isConnected) { l.placed = true; paint(l, now); }
    // Never placed within a minute: it was built and dropped.
    else if (l.placed || now - l.born > 60_000) live.delete(l);
  }
  if (!live.size) {
    window.clearInterval(timer);
    timer = 0;
  }
}

function inkOf(set: SpriteSet): { left: number; right: number } {
  let left = Infinity, right = -Infinity;
  for (const [p, x] of set.clips.idle.frames[0]!.layers) {
    for (const row of set.parts[p] ?? []) {
      left = Math.min(left, x);
      right = Math.max(right, x + row.length);
    }
  }
  return { left, right };
}

/** One canvas per set, all on one wire line and as wide as the widest (a row of cards compares at
 *  a glance), each drawn centred at `scale` pixels a cell. `room` leaves space for the greeting's
 *  raised wings. */
export function liveFigures(sets: readonly SpriteSet[], scale = 3, room = 6): HTMLCanvasElement[] {
  const inks = sets.map(inkOf);
  const W = Math.max(...inks.map((i) => i.right - i.left)) + room * 2;
  const WIRE = Math.max(...sets.map(perchOf)) + room;
  return sets.map((set, n) => {
    const canvas = document.createElement("canvas");
    canvas.width = W * scale;
    canvas.height = (WIRE + 2) * scale;
    // As drawn, never stretched to another card's box.
    canvas.style.width = `${W * scale}px`;
    canvas.style.height = `${(WIRE + 2) * scale}px`;
    canvas.setAttribute("aria-hidden", "true");
    const ink = inks[n]!;
    const l: Live = { canvas, set, x: Math.round((W - (ink.right - ink.left)) / 2 - ink.left), y: WIRE - perchOf(set), scale, hoverAt: null, cache: new FrameCache(set), born: performance.now() };
    paint(l, 0);
    if (!still()) {
      live.add(l);
      if (!timer) timer = window.setInterval(tick, 80);
    }
    return canvas;
  });
}

/** The card a canvas sits in greets the pointer: hovering anywhere on it plays the hello. */
export function greetOnHover(card: HTMLElement, canvas: HTMLCanvasElement): void {
  if (still()) return;
  card.addEventListener("pointerenter", () => {
    for (const l of live) if (l.canvas === canvas) l.hoverAt = performance.now();
  });
  card.addEventListener("pointerleave", () => {
    for (const l of live) if (l.canvas === canvas) l.hoverAt = null;
  });
}

/** A figure card: its live canvas, its name, and a second line (a species, a latin name). */
export function figureCard(canvas: HTMLCanvasElement, label: string, sub: string, on: boolean | null, pick?: () => void): HTMLElement {
  const parts = [canvas, el("span", { class: "species-name", text: label }), el("span", { class: "species-latin", text: sub })];
  const card = pick
    ? el("button", { class: `species${on ? " on" : ""}`, onclick: () => !on && pick() }, ...parts)
    : el("li", { class: "flock-bird warrior-card" }, ...parts);
  if (pick) card.setAttribute("aria-pressed", String(!!on));
  greetOnHover(card, canvas);
  return card;
}

/** A member's label is "Name · Species": the name leads, the species it stands for under it. */
export function splitLabel(label: string): [string, string] {
  const [name, sub] = t(label).split(" · ");
  return [name ?? "", sub ?? ""];
}

/** Every Type as a list, each with its own face (its portrait, as the Nest's roster draws one): the
 *  birds' black vulture, a cast's icon member. A change that returns nothing only browses. */
export function castList(current: CastId, change: (id: CastId) => Promise<void> | void, casts: readonly CastEntry[] = CASTS): HTMLElement {
  const box = el("div", { class: "cast-list" });
  box.setAttribute("role", "radiogroup");
  const paintOn = (id: CastId) => {
    for (const b of box.children) {
      const on = (b as HTMLElement).dataset.cast === id;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    }
  };
  casts.forEach((c) => {
    const b = el("button", {
      class: "cast-option",
      onclick: () => {
        if (b.classList.contains("on") || box.getAttribute("aria-busy") === "true") return;
        const before = (box.querySelector(".cast-option.on") as HTMLElement | null)?.dataset.cast ?? current;
        paintOn(c.id);
        // A change that only shows another list saves nothing, so it says nothing.
        const saving = change(c.id);
        if (saving) saveSetting(box, () => saving, () => paintOn(before));
      },
    }, faceCanvas(c.iconSet(), 40, "cast-face"), el("span", { class: "cast-name", text: t(c.label) }));
    b.dataset.cast = c.id;
    b.setAttribute("role", "radio");
    box.append(b);
  });
  paintOn(current);
  return box;
}

export const castIsDrawn = (): boolean => CASTS.some((c) => c.id === castNow() && c.members.length > 0);
