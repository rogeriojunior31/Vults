// A small line chart of one measure over time: data, not an icon (scripts/check-icons.mjs).
import type { Sample } from "./view.gen";
import { t } from "./i18n";

const NS = "http://www.w3.org/2000/svg";
const W = 240, H = 40;

/** One measure over the session, on its own scale (never two y-scales in one chart). */
export function spark(trace: Sample[], value: (p: Sample) => number | null | undefined, max: number | null, say: (v: number) => string): Element | null {
  const points = trace.flatMap((p) => { const v = value(p); return v == null ? [] : [[p.secs, v] as const]; });
  // A line needs a story: three readings over five minutes, and a value that moved. Two points
  // just after a restart drew a flat bar that said nothing.
  if (points.length < 3 || points[points.length - 1][0] - points[0][0] < 300) return null;
  const x0 = points[0][0], span = points[points.length - 1][0] - x0;
  const values = points.map(([, v]) => v);
  // From its lowest to its highest: a total that grows reads as growth, not as a full block.
  const low = max == null ? Math.min(...values) : 0, high = max ?? Math.max(...values);
  if (high - low <= Math.abs(high) * 1e-3) return null;
  const xy = points.map(([s, v]) => [((s - x0) / span) * W, H - 3 - ((v - low) / (high - low)) * (H - 6)] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("class", "metric-spark");
  const path = (d: string, cls: string) => { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); p.setAttribute("class", cls); return p; };
  svg.append(path(line, "spark-line"));
  // Hover: each point's own band says its value and when, wider than the line itself.
  points.forEach(([s, v], i) => {
    const from = i ? (xy[i - 1][0] + xy[i][0]) / 2 : 0, to = i < xy.length - 1 ? (xy[i][0] + xy[i + 1][0]) / 2 : W;
    const hit = document.createElementNS(NS, "rect");
    hit.setAttribute("x", from.toFixed(1)); hit.setAttribute("width", Math.max(1, to - from).toFixed(1));
    hit.setAttribute("y", "0"); hit.setAttribute("height", String(H)); hit.setAttribute("class", "spark-hit");
    const tip = document.createElementNS(NS, "title");
    tip.textContent = t("{value} after {n} min", { value: say(v), n: Math.round(s / 60) });
    hit.append(tip); svg.append(hit);
  });
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", t("{value} after {n} min", { value: say(points[points.length - 1][1]), n: Math.round(points[points.length - 1][0] / 60) }));
  return svg;
}
