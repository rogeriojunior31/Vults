// Redraws a box only when what it shows changed, so a view arriving every second while an agent
// works does not take away hover, an open menu, a text selection or a click about to land.

const drawn = new WeakMap<Element, string>();
// The clocks repaint themselves every second (flock.ts, tickDeadlines): their text is not what was drawn.
const CLOCK = /(<span class="(?:deadline|perch-clock)[^"]*"[^>]*>)[\s\S]*?<\/span>/g;

const markup = (n: Node): string | null => {
  const html = (n as Element).outerHTML;
  return typeof html === "string" ? html : n.nodeType === 3 ? n.textContent ?? "" : null;
};

/** Replaces `box`'s children with `nodes` unless they show the same as last time. An unchanged box
 *  keeps its earlier handlers, so whatever a handler acts on must show in the markup; `force` draws
 *  anyway (a permission card: its buttons carry a request the markup may not tell apart). */
export function patch(box: Element, force: boolean, ...nodes: Node[]): void {
  const parts = nodes.map(markup);
  // A node that cannot say what it shows is always drawn.
  const next = parts.includes(null) ? null : parts.join("\u0000").replace(CLOCK, "$1");
  if (!force && next !== null && drawn.get(box) === next && box.childNodes?.length === nodes.length) return;
  if (next === null) drawn.delete(box); else drawn.set(box, next);
  box.replaceChildren(...nodes);
}
