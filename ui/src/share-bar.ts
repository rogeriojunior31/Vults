// A whole split into its parts (t3code's *Cost by type*): one rounded bar with 2 px gaps, and a
// legend that carries every figure, since the bar itself is hidden from a reader.
import { el } from "./dom";

export interface SharePart {
  label: string;
  value: number;
  /** The figure as the legend says it ($2.08, 396M). */
  text: string;
  color: string;
}

export function shareBar(title: string, parts: SharePart[]): HTMLElement {
  const bar = el("div", { class: "share-bar" });
  bar.setAttribute("aria-hidden", "true");
  const legend = el("ul", { class: "share-legend" });
  legend.setAttribute("aria-label", title);
  for (const p of parts) {
    if (p.value > 0) {
      const part = el("span");
      part.style.flexGrow = String(p.value);
      part.style.background = p.color;
      bar.append(part);
    }
    const swatch = el("span", { class: "share-swatch" });
    swatch.style.background = p.color;
    legend.append(el("li", {}, swatch, el("span", { class: "share-label", text: p.label }), el("strong", { text: p.text })));
  }
  return el("section", { class: "share" }, el("h3", { class: "share-title", text: title }), bar, legend);
}
