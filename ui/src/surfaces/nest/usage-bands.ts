// Usage on this computer's Tokens chart: data drawn as smooth stacked bands. A chart, not an icon,
// so check-icons leaves this file alone; icons still come from icons.ts and brands.ts.
const SVG = "http://www.w3.org/2000/svg";
const svg = (tag: string, attrs: Record<string, string> = {}): SVGElement => {
  const node = document.createElementNS(SVG, tag) as SVGElement;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};
let gradients = 0;

/** A monotone cubic through the points (Fritsch-Carlson): the curve never overshoots a value, so a
 *  smooth area still reads exactly at each bucket. The segments only; the caller places the pen. */
export function monotone(pts: [number, number][]): string {
  const n = pts.length;
  if (n < 2) return "";
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1]![0] - pts[i]![0]);
    m.push(dx[i]! ? (pts[i + 1]![1] - pts[i]![1]) / dx[i]! : 0);
  }
  const tg = pts.map((_, i) => i === 0 ? m[0]! : i === n - 1 ? m[n - 2]! : m[i - 1]! * m[i]! <= 0 ? 0 : (m[i - 1]! + m[i]!) / 2);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { tg[i] = 0; tg[i + 1] = 0; continue; }
    const a = tg[i]! / m[i]!, b = tg[i + 1]! / m[i]!, s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); tg[i] = k * a * m[i]!; tg[i + 1] = k * b * m[i]!; }
  }
  let d = "";
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!, [x1, y1] = pts[i + 1]!, h = dx[i]! / 3;
    d += ` C${(x0 + h).toFixed(2)},${(y0 + tg[i]! * h).toFixed(2)} ${(x1 - h).toFixed(2)},${(y1 - tg[i + 1]! * h).toFixed(2)} ${x1.toFixed(2)},${y1.toFixed(2)}`;
  }
  return d;
}

/** Tokens' form: each provider a smooth band stacked on the ones below, filled with its color
 *  fading down, its top edge drawn. The columns stay on top, empty, for the hover and the keys. */
export function areas(data: Map<string, number[]>, n: number, top: number, colorOf: (provider: string) => string): SVGElement {
  const W = 1000, H = 100;
  const x = (i: number) => ((i + 0.5) / n) * W;
  const y = (v: number) => H - Math.max(0, Math.min(1, v / top)) * H;
  const root = svg("svg", { class: "uc-areas", viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none" });
  root.setAttribute("aria-hidden", "true");
  const defs = svg("defs");
  root.append(defs);
  const below = new Array(n).fill(0) as number[];
  for (const [provider, row] of data) {
    const lower = below.slice();
    const upper = below.map((b, i) => b + (row[i] ?? 0));
    upper.forEach((v, i) => { below[i] = v; });
    const id = `uc-fill-${++gradients}`;
    const color = colorOf(provider);
    const grad = svg("linearGradient", { id, x1: "0", y1: "0", x2: "0", y2: "1" });
    const stop = (offset: string, opacity: string) => {
      const s = svg("stop", { offset });
      s.setAttribute("style", `stop-color: ${color}; stop-opacity: ${opacity}`);
      return s;
    };
    grad.append(stop("0", ".55"), stop("1", ".08"));
    defs.append(grad);
    const up: [number, number][] = upper.map((v, i) => [x(i), y(v)]);
    const down: [number, number][] = lower.map((v, i) => [x(i), y(v)] as [number, number]).reverse();
    const edge = `M${up[0]![0].toFixed(2)},${up[0]![1].toFixed(2)}${monotone(up)}`;
    const fill = `${edge} L${down[0]![0].toFixed(2)},${down[0]![1].toFixed(2)}${monotone(down)} Z`;
    const g = svg("g", { class: "uc-area" });
    g.dataset.provider = provider;
    g.append(svg("path", { d: fill, fill: `url(#${id})` }));
    const line = svg("path", { d: edge, class: "uc-line" });
    line.setAttribute("style", `stroke: ${color}`);
    g.append(line);
    root.append(g);
  }
  return root;
}
