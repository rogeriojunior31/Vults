// A card opens under a pointer or keyboard that may be busy with another window: every answer in
// its first moments is ignored (rule 2), clicks and keys alike, on every surface.
export const ARM_MS = 600;

export type ArmSurface = "island" | "nest" | "chat";

const firstShown = new Map<string, number>();

/** When this request's card first appeared on this surface; a redraw is not a new card. */
export function shownAt(request: string, surface: ArmSurface = "island"): number {
  const key = `${surface}:${request}`;
  let at = firstShown.get(key);
  if (at === undefined) {
    at = performance.now();
    firstShown.set(key, at);
    if (firstShown.size > 128) firstShown.delete(firstShown.keys().next().value as string);
  }
  return at;
}

/** Whether an answer to this request may count now. Unseen requests start their window now. */
export function isArmed(request: string, surface: ArmSurface = "island"): boolean {
  return performance.now() - shownAt(request, surface) >= ARM_MS;
}

/** Marks an element as the card for `request` so a hotkey handler can find its arming window. */
export function markArmed<E extends HTMLElement>(node: E, request: string, surface: ArmSurface): E {
  node.dataset.armRequest = request;
  node.dataset.armSurface = surface;
  shownAt(request, surface);
  return node;
}

/** The arming window of the card holding `node`, if it is in one: closed means ignore. */
export function armedAt(node: Element | null | undefined): boolean {
  const card = node && typeof node.closest === "function" ? node.closest<HTMLElement>("[data-arm-request]") : null;
  if (!card) return true;
  return isArmed(card.dataset.armRequest!, (card.dataset.armSurface as ArmSurface) ?? "island");
}
