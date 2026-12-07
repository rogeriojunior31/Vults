import type { SpriteSet } from "./sprites";

// A bird's silhouette edge, kept visible on the ground it is drawn on.

/** The letters drawn on a bird's silhouette edge: the line and the dark hand's feather tips. */
export const OUTLINE = ["K", "z"] as const;

export function luma(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function toward(hex: string, target: number, t: number): string {
  const channel = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + target * t);
  return "#" + [1, 3, 5].map((i) => channel(i).toString(16).padStart(2, "0")).join("");
}

/** The color lifted toward white, keeping its hue, until its luminance reaches `floor`. */
export function atLeast(hex: string, floor: number): string {
  let out = hex;
  for (let t = 0.02; luma(out) < floor && t <= 1; t += 0.02) out = toward(hex, 255, t);
  return out;
}

/**
 * The line's colors on a dark grey ground (the Nest's panels), where the line drawn for the
 * island's black sits at the ground's own value and the bird's edge goes soft. Black reads there,
 * as on paper; a black-bodied bird would lose its edge to a black line, so its line is lifted a
 * step above the ground instead. Nothing on black (the line already clears it) or on a light ground.
 * Measured with figureCheckLit on every frame: 759 soft edges on #141518 become 0.
 */
export function edgeOn(palette: Record<string, string>, ground: string | null): Record<string, string> {
  const g = ground ? luma(ground) : 0;
  if (g < 0.03 || g > 0.5) return {};
  const darkBody = luma(palette.b ?? "#000000") < g + 0.05;
  const out: Record<string, string> = {};
  for (const k of OUTLINE) if (palette[k]) out[k] = darkBody ? atLeast(palette[k], g + 0.09) : "#000000";
  return out;
}

/** The first opaque background behind an element, as #rrggbb, or null when nothing is painted.
 *  Read back through a one-pixel canvas: a color-mix() computes to color(srgb …), not rgb(). */
export function groundOf(el: Element | null): string | null {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  // A canvas whose pixels cannot be read (a check's stand-in DOM) knows no ground: the default line.
  if (typeof ctx?.getImageData !== "function") return null;
  for (; el; el = el.parentElement) {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = getComputedStyle(el).backgroundColor;
    ctx.fillRect(0, 0, 1, 1);
    const px = ctx.getImageData(0, 0, 1, 1)?.data;
    if (!px) return null;
    const [r, g, b, a] = px;
    if (a === 255) return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
  }
  return null;
}

/** One color map per set, band color and ground, so a frame at 30 fps allocates none: the band
 *  (A), and the line where the ground behind the canvas would swallow it (edgeOn). */
export class BandColors {
  private readonly maps = new WeakMap<SpriteSet, Map<string, Record<string, string>>>();
  of(set: SpriteSet, color: string, ground: string | null): Record<string, string> {
    let bySet = this.maps.get(set);
    if (!bySet) this.maps.set(set, (bySet = new Map()));
    const key = `${color}|${ground}`;
    let a = bySet.get(key);
    if (!a) bySet.set(key, (a = { A: color, ...edgeOn(set.palette, ground) }));
    return a;
  }
}
