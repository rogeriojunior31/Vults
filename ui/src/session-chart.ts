// A session's measure over its life, with its time axis, scale and a hover readout: data drawn
// in code, not an icon (scripts/check-icons.mjs). One measure, one scale, at a time.
import type { Sample } from "./view.gen";
import { el } from "./dom";
import { t } from "./i18n";

const NS = "http://www.w3.org/2000/svg";
const W = 600, H = 150;

export type Measure = {
  value: (p: Sample) => number | null | undefined;
  /** A fixed top (a percentage's 100); none scales to the session's own highest. */
  max: number | null;
  say: (v: number) => string;
  name: string;
};

/** The point under the pointer or the keys, by measure and time: the Nest redraws on every
 *  update, and the readout must survive it. */
let held: { name: string; secs: number; focused: boolean } | null = null;

export const minutes = (secs: number) => (secs < 3600
  ? t("{n} min", { n: Math.floor(secs / 60) })
  : `${Math.floor(secs / 3600)} h ${String(Math.round((secs % 3600) / 60)).padStart(2, "0")}`);

/** The chart, or why there is none yet. */
export function sessionChart(trace: Sample[], m: Measure): HTMLElement {
  const points = trace.flatMap((p) => { const v = m.value(p); return v == null ? [] : [[p.secs, v] as const]; });
  if (points.length < 2 || points[points.length - 1][0] === points[0][0]) {
    return el("p", { class: "session-chart-empty", text: t("The chart starts with the session's second reading.") });
  }
  const x0 = points[0][0], span = points[points.length - 1][0] - x0;
  const top = m.max ?? (Math.max(...points.map(([, v]) => v)) * 1.08 || 1);
  const xy = points.map(([s, v]) => [((s - x0) / span) * W, H - (Math.min(v, top) / top) * H] as const);
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("class", "session-chart-plot");
  svg.setAttribute("aria-hidden", "true");
  const path = (d: string, cls: string) => { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); p.setAttribute("class", cls); return p; };
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  // Recessive guides at a quarter, half and three quarters of the scale.
  const guides = [0.25, 0.5, 0.75].map((f) => path(`M0,${(H * f).toFixed(1)}H${W}`, "session-chart-guide"));
  svg.append(...guides, path(`${line}L${W},${H}L0,${H}Z`, "session-chart-area"), path(line, "session-chart-line"));

  const cursor = el("div", { class: "session-chart-cursor" });
  const dot = el("div", { class: "session-chart-dot" });
  const readout = el("div", { class: "session-chart-readout" });
  for (const n of [cursor, dot, readout]) n.hidden = true;
  const plot = el("div", { class: "session-chart-plot-box" }, svg, cursor, dot, readout);
  plot.tabIndex = 0;
  const last = points.length - 1;
  plot.setAttribute("role", "img");
  plot.setAttribute("aria-label", t("{measure}: {from} to {to} over {time}", {
    measure: m.name, from: m.say(points[0][1]), to: m.say(points[last][1]), time: minutes(span),
  }));
  let shown = -1;
  const show = (i: number) => {
    shown = Math.max(0, Math.min(last, i));
    const [x, y] = xy[shown];
    const left = `${(x / W) * 100}%`;
    cursor.style.left = left; dot.style.left = left; dot.style.top = `${(y / H) * 100}%`;
    readout.textContent = `${m.say(points[shown][1])} · ${minutes(points[shown][0])}`;
    // The readout stays inside the plot: it flips to the cursor's left past the middle.
    readout.style.left = x < W / 2 ? left : "";
    readout.style.right = x < W / 2 ? "" : `${100 - (x / W) * 100}%`;
    for (const n of [cursor, dot, readout]) n.hidden = false;
    held = { name: m.name, secs: points[shown][0], focused: document.activeElement === plot };
  };
  const hide = () => { shown = -1; held = null; for (const n of [cursor, dot, readout]) n.hidden = true; };
  const nearest = (clientX: number) => {
    const box = plot.getBoundingClientRect();
    const at = ((clientX - box.left) / Math.max(1, box.width)) * W;
    let best = 0;
    xy.forEach(([x], i) => { if (Math.abs(x - at) < Math.abs(xy[best][0] - at)) best = i; });
    return best;
  };
  plot.addEventListener("pointermove", (e) => show(nearest(e.clientX)));
  plot.addEventListener("pointerleave", hide);
  plot.addEventListener("blur", () => { if (plot.isConnected) hide(); });
  plot.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (e.key === "Home" || e.key === "End") { e.preventDefault(); show(e.key === "Home" ? 0 : last); return; }
    if (!step) return;
    e.preventDefault();
    show(shown < 0 ? last : shown + step);
  });

  const scale = el("div", { class: "session-chart-scale" },
    el("span", { text: m.say(top) }), el("span", { text: m.say(top / 2) }), el("span", { text: m.say(0) }));
  const axis = el("div", { class: "session-chart-axis" },
    el("span", { text: minutes(x0) }), el("span", { text: minutes(x0 + span / 2) }), el("span", { text: minutes(x0 + span) }));
  scale.setAttribute("aria-hidden", "true"); axis.setAttribute("aria-hidden", "true");
  if (held?.name === m.name) {
    const again = held;
    const at = points.reduce((best, [secs], i) => (Math.abs(secs - again.secs) < Math.abs(points[best][0] - again.secs) ? i : best), 0);
    // Once in the page: its box exists, the readout lands where it was, focus comes back.
    queueMicrotask(() => { if (!plot.isConnected) return; if (again.focused) plot.focus({ preventScroll: true }); show(at); });
  }
  return el("div", { class: "session-chart-body" }, scale, plot, el("span"), axis);
}
