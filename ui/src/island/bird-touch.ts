/**
 * A bird's button on a flock (the open island's, the Nest's): the pointer or the keyboard over it
 * and the bird reacts as its temper says; the pointer resting on it a while pets it. One timer per
 * flock, so another surface's pointer never cancels it. A touch is a tap that opens the session:
 * it neither startles the bird first nor pets it.
 */
export interface Flockish {
  hover(k: string | null): void;
  pet(k: string): boolean;
}

export function birdTouch(scene: Flockish, petAfterMs: number, call?: (k: string) => void) {
  let timer: number | undefined;
  let petting: string | null = null;
  const stop = () => {
    window.clearTimeout(timer);
    petting = null;
  };
  return {
    /** Wires a bird's button to its session's key. */
    wire(button: HTMLElement, key: string): void {
      button.addEventListener("pointerenter", (e) => {
        if ((e as PointerEvent).pointerType === "touch") return;
        scene.hover(key);
        // One up in the sky comes down to its perch, as in the pill.
        call?.(key);
        window.clearTimeout(timer);
        petting = key;
        timer = window.setTimeout(() => {
          if (petting === key) scene.pet(key);
        }, petAfterMs);
      });
      button.addEventListener("pointerleave", () => {
        scene.hover(null);
        if (petting === key) stop();
      });
      button.addEventListener("focus", () => scene.hover(key));
      button.addEventListener("blur", () => {
        scene.hover(null);
        if (petting === key) stop();
      });
    },
    /** The flock went out of sight: a pet that was coming goes with it. */
    stop,
    petting: () => petting,
  };
}
