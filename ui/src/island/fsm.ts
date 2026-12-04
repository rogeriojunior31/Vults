// When the island is hidden, compact or open. No DOM: it takes the pointer, clicks and news, and
// reports transitions.
//
//   hidden ──pointer on the wake strip──▶ compact ──click──▶ open
//      ▲                                    │  ▲                │
//      └──── nobody on the wire, 60 s ──────┘  └── pointer away for `foldAfter`, or Fold ──┘
//
// With *Open on hover* (Settings → General, off by default) a pointer that stays on the strip or
// the pill for `hoverOpenMs` opens the island all the way. An island opened that way folds
// `hoverFoldMs` after the pointer leaves, unless the user clicked in it: then it is any open island.
//
// A permission waiting for an answer opens the island and pins it: it never folds by itself until
// the card is answered. The chat holds it open too (it has the keyboard: folding mid-sentence
// would throw the user's typing away).
//
// The presets (ADR 0006) change only the rest. Panel: the app lives in the tray, the island is
// hidden at rest with nothing on screen to wake it; only the tray (or a card, a chat) opens it,
// and folding hides it again. Like a panel's popup it also folds when the user goes to another
// of the app's windows (Settings): open in the corner, it would cover that window's controls. Quiet: hidden at rest too, though the strip at the top still wakes
// it, and news on the wire never does. Paused: the pill stays, saying so, and never hides.
//
// The Nest open (Room or Full) is the same surface grown larger (ADR 0006): the island steps aside
// as by the panel, hidden with nothing to wake it, until the Nest closes or goes back to Quick.
// A card opens it only when the user is not in the Nest: there the Nest answers it (ADR 0006), and
// anywhere else an agent never waits unseen.

export type Mode = "hidden" | "compact" | "open";
export type Presence = "island" | "panel" | "quiet" | "paused";

const machines = new Set<IslandMachine>();
let presence: Presence = "island";

/** The preset, for every island on the page, at once. */
export function setPresence(next: Presence): void {
  if (next === presence) return;
  presence = next;
  for (const m of machines) m.presenceChanged(performance.now());
}

export function presenceNow(): Presence {
  return presence;
}

/** The Nest is open (Room or Full): the island steps aside (ADR 0006). */
let nestOpen = false;

/** Whether the Nest is open: the island's own openings (a digest, a recap, the hello) wait. */
export function nestIsOpen(): boolean {
  return nestOpen;
}

/** The Nest opened or closed, for every island on the page, at once. */
export function setNestOpen(on: boolean): void {
  if (on === nestOpen) return;
  nestOpen = on;
  for (const m of machines) m.presenceChanged(performance.now());
}

/** The user is in the Nest (its window has the focus and shows it): the Nest answers the cards. */
let nestHolds = false;

export function nestHoldsCards(): boolean {
  return nestHolds;
}

export function setNestHolds(on: boolean): void {
  nestHolds = on;
}

/** Nothing on screen wakes the island, and another of the app's windows folds it: by the panel, or
 *  while the Nest is open. */
export function inPanel(): boolean {
  return presence === "panel" || nestOpen;
}

/** At rest the island draws nothing: by the panel, quiet, or while the Nest is open. */
const hiddenAtRest = () => nestOpen || presence === "panel" || presence === "quiet";

/** Nothing is shown: every island on the page is hidden. */
export function resting(): boolean {
  return [...machines].every((m) => m.mode === "hidden");
}

export class IslandMachine {
  mode: Mode = hiddenAtRest() ? "hidden" : "compact";
  onChange: ((from: Mode, to: Mode) => void) | null = null;

  constructor() {
    machines.add(this);
  }

  /** Open → compact, this long after the pointer leaves. */
  foldAfterMs = 15_000;
  /** Compact → hidden, this long after the pointer leaves, while nobody is on the wire. */
  hideAfterMs = 60_000;
  /** Something waits for the user: no folding by itself. */
  pinned = false;
  /** Mode the island was in before a permission auto-opened it, to restore right after answering. */
  private returnTo: Mode | null = null;
  /** The user is busy in the island (the chat): no folding by itself either. */
  private engaged = false;
  /** Sessions on the wire: a compact island with birds on it never hides. Null until first told. */
  private occupied: boolean | null = null;

  /** Hovering opens the island (Settings → General → Open on hover). */
  openOnHover = false;
  /** How long the pointer stays before a hover opens: passing over the top edge opens nothing. */
  hoverOpenMs = 300;
  /** How long a hover-opened island stays once the pointer leaves: no flicker at its edge. */
  hoverFoldMs = 600;
  /** Open because of a hover, until the user clicks in it. */
  private byHover = false;
  private hoverTimer: number | undefined;

  private pointerIn = false;
  get pointerInside(): boolean {
    return this.pointerIn;
  }
  private foldTimer: number | undefined;
  private hideTimer: number | undefined;
  /** When the open island will fold, for the countdown; null when it won't. */
  foldAt: number | null = null;

  pointerEntered(): void {
    this.pointerIn = true;
    this.clearTimers();
    if (this.mode === "hidden" && !inPanel()) this.go("compact");
    if (this.openOnHover && this.mode === "compact" && !inPanel()) {
      this.hoverTimer = window.setTimeout(() => {
        this.hoverTimer = undefined;
        if (!this.pointerIn || this.mode !== "compact") return;
        this.byHover = true;
        this.go("open");
      }, this.hoverOpenMs);
    }
  }

  pointerLeft(now: number): void {
    this.pointerIn = false;
    this.schedule(now);
  }

  click(): void {
    this.byHover = false;
    this.returnTo = null;
    if (this.mode === "compact") this.go("open");
  }

  /** A click inside the open island: one opened by a hover now stays like any other. */
  interacted(): void {
    this.byHover = false;
  }

  /** Fold button, Escape, the OK on a card. */
  fold(now: number): void {
    if (this.pinned) return;
    this.byHover = false;
    this.go(this.rest());
    this.schedule(now);
  }

  /** Opened for the user (the tray's Chat…, a dropped file). */
  open(now: number): void {
    this.byHover = false;
    this.returnTo = null;
    this.go("open");
    this.schedule(now);
  }

  setEngaged(on: boolean, now: number): void {
    if (on === this.engaged) return;
    this.engaged = on;
    this.schedule(now);
  }

  /** A permission: open now, and stay open; remember the prior mode to return once answered. */
  openPinned(): void {
    if (!this.pinned && this.mode !== "open") this.returnTo = this.mode;
    this.pinned = true;
    this.byHover = false;
    this.clearTimers();
    this.go("open");
  }

  /** The permission was answered (or withdrawn): return immediately to the prior mode if auto-opened. */
  unpin(now: number): void {
    if (!this.pinned) return;
    this.pinned = false;
    const back = this.returnTo;
    this.returnTo = null;
    if (back && !this.engaged) {
      const target: Mode = back === "hidden" && !hiddenAtRest() && this.occupied ? "compact" : back;
      this.go(target);
    }
    this.schedule(now);
  }

  /** Something happened on the wire: show the compact island if it was hidden (not in a preset
   *  that keeps the rest quiet). */
  reveal(now: number): void {
    // News wakes the Island preset only; never while the Nest is open (ADR 0006).
    if (this.mode !== "hidden" || presence !== "island" || nestOpen) return;
    this.go("compact");
    this.schedule(now);
  }

  /** Sessions arrived or left: an empty wire may hide again. */
  setOccupied(occupied: boolean, now: number): void {
    if (occupied === this.occupied) return;
    this.occupied = occupied;
    this.schedule(now);
  }

  /** The lab and screenshots: open and never fold. */
  hold(open: boolean): void {
    this.pinned = open;
    this.clearTimers();
    this.go(open ? "open" : this.rest());
  }

  /** Another of the app's windows took the focus. By the panel an open island folds, unless a
   *  card or the chat holds it (ADR 0006: a waiting card stays in sight). */
  away(now: number): void {
    if (this.mode !== "open" || !inPanel() || this.pinned || this.engaged) return;
    this.go(this.rest());
    this.schedule(now);
  }

  /** The preset changed: a resting island takes the new preset's rest. Into Panel an open one
   *  folds too, unless a card or the chat holds it: it moves to the corner, and would land open
   *  over the window that switched it. */
  presenceChanged(now: number): void {
    if (this.mode !== "open" || (inPanel() && !this.pinned && !this.engaged)) this.go(this.rest());
    this.schedule(now);
  }

  /** Where the island rests: compact at the top, hidden by the panel or when quiet. */
  private rest(): Mode {
    return hiddenAtRest() ? "hidden" : "compact";
  }

  private schedule(now: number): void {
    this.clearTimers();
    if (this.pointerIn) return;
    if (this.mode === "open" && !this.pinned && !this.engaged && this.byHover) {
      // Too short for a countdown: `foldAt` stays null.
      this.foldTimer = window.setTimeout(() => {
        this.byHover = false;
        this.go(this.rest());
        this.schedule(now + this.hoverFoldMs);
      }, this.hoverFoldMs);
    } else if (this.mode === "open" && !this.pinned && !this.engaged) {
      this.foldAt = now + this.foldAfterMs;
      this.foldTimer = window.setTimeout(() => {
        this.foldAt = null;
        this.go(this.rest());
        this.schedule(now + this.foldAfterMs);
      }, this.foldAfterMs);
    } else if (this.mode === "compact" && presence !== "paused" && (!this.occupied || hiddenAtRest())) {
      this.hideTimer = window.setTimeout(
        () => this.go("hidden"),
        this.hideAfterMs,
      );
    }
  }

  private clearTimers(): void {
    window.clearTimeout(this.foldTimer);
    window.clearTimeout(this.hideTimer);
    window.clearTimeout(this.hoverTimer);
    this.foldTimer = undefined;
    this.hideTimer = undefined;
    this.hoverTimer = undefined;
    this.foldAt = null;
  }

  private go(next: Mode): void {
    if (next !== "open") this.byHover = false;
    if (next === this.mode) return;
    const from = this.mode;
    this.mode = next;
    this.onChange?.(from, next);
  }
}
