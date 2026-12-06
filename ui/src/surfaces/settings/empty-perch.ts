// An empty Settings page keeps Zeca on his wire: the Room's perch, one per place, so a page with
// nothing in it yet still says whose app this is. He waves when clicked; he is decoration to a
// screen reader, the words beside him say what is empty.
import { createRoomEmptyPerch, resolveGreetingSet, type RoomEmptyPerch } from "../../chat/empty-greeting";
import { el } from "../../dom";

const perches = new Map<string, RoomEmptyPerch>();

export function zecaPerch(place: string): HTMLElement {
  let perch = perches.get(place);
  if (!perch) {
    perch = createRoomEmptyPerch();
    perch.element.tabIndex = -1;
    perch.element.setAttribute("aria-hidden", "true");
    perches.set(place, perch);
  }
  // Detached on another page, its ResizeObserver sees no box and stops the timer itself.
  perch.update({ visible: true, active: true, name: "Zeca", set: resolveGreetingSet(null), clip: "idle" });
  return perch.element;
}

/** Nothing here yet: Zeca, what is missing, and the one or two clicks that fill it. */
export function emptyState(place: string, title: string, text: string, ...actions: HTMLElement[]): HTMLElement {
  return el(
    "section",
    { class: "card settings-empty" },
    zecaPerch(place),
    el("strong", { text: title }),
    el("p", { class: "note", text }),
    actions.length ? el("div", { class: "actions" }, ...actions) : null,
  );
}
