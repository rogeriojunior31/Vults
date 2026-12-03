// Where the island's shape sits in its window. At the top of the screen it hangs from the window's
// top edge. In Panel mode the window sits in the panel's corner: by a bottom (or side) panel the
// shape stands on the window's bottom edge instead, and while it rests nothing takes the mouse.
// On the Windows taskbar the window's edge is the taskbar's outer edge: the pill sits in the middle
// of the strip (a gap from that edge), at the window's middle or, beside the status icons, at its
// right edge, and opens away from the taskbar.
// The geometry is render.ts's; this only moves it and the input region with it.
import "./dock.css";
import { inPanel, resting, setPresence, type Presence } from "./fsm";
import { COMPACT_H } from "./scene";

export type Place = { presence: Presence; dock: "top" | "bottom"; strip?: number; align?: "center" | "end" };

let place: Place = { presence: "island", dock: "top" };
/** Between the window's edge and the pill on the taskbar: half of what the strip has to spare. */
let gap = 0;
/** The last region render.ts asked for, before the dock moved it. */
let asked: [number, number, number, number] = [0, 0, 0, 0];
let send: (x: number, y: number, w: number, h: number) => void = () => {};

/** Where `send` delivers the region (the bridge). */
export function routeLayout(to: typeof send): void {
  send = to;
  // createIsland can measure before the bridge is connected; do not lose that first region.
  layout(...asked, resting());
}

/** render.ts's region, moved to where the shape is drawn. `hidden` is the resting island. */
export function layout(x: number, y: number, w: number, h: number, hidden: boolean): void {
  asked = [x, y, w, h];
  if (inPanel() && hidden) return send(0, 0, 0, 0);
  const left = place.align === "end" ? window.innerWidth - w : x;
  if (place.dock === "bottom") send(left, window.innerHeight - h - y - gap, w, h);
  else send(left, y + gap, w, h);
}

const KEPT = "place";

/** Where the island was last time, before the app says (so a Panel or Quiet start never flashes
 *  the pill). Call before the island is built. */
export function restorePlace(): void {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? "null") as Place | null;
    if (kept && (kept.presence !== "island" || kept.strip)) apply(kept);
  } catch {
    // No storage: the app's answer comes a moment later anyway.
  }
}

/** The app moved the island: the page follows, at once. */
export function setPlace(next: Place, hidden: () => boolean): void {
  apply(next);
  try {
    localStorage.setItem(KEPT, JSON.stringify(next));
  } catch {
    // Only a convenience for the next start.
  }
  layout(...asked, hidden());
}

function apply(next: Place): void {
  place = next;
  gap = next.strip ? Math.max(0, Math.floor((next.strip - COMPACT_H) / 2)) : 0;
  document.body.style.setProperty("--strip-gap", `${gap}px`);
  document.body.classList.toggle("on-taskbar", !!next.strip);
  document.body.classList.toggle("align-end", next.align === "end");
  document.body.classList.toggle("panel", next.presence === "panel");
  document.body.classList.toggle("dock-bottom", next.dock === "bottom");
  setPresence(next.presence);
}
