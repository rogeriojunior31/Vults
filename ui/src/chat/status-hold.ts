/** Calm 5 s anti-flicker hold for live working status phrases (`CHAT-3`). */
export const STATUS_HOLD_MS = 5_000;

export type StatusHoldClock = {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
};

export interface StatusHoldOptions {
  clock?: StatusHoldClock;
  onChange?: (phrase: string | null) => void;
}

export interface StatusHold {
  update: (phrase: string | null, busy: boolean, options?: { hold?: boolean }) => string | null;
  current: () => string | null;
  pending: () => string | null;
  clear: () => void;
  dispose: () => void;
}

export interface SessionStatusInput {
  key: string;
  phrase: string | null;
  busy: boolean;
  hold?: boolean;
}

export interface SessionStatusHolds {
  sync: (entries: readonly SessionStatusInput[]) => void;
  get: (key: string) => string | null;
  dispose: () => void;
}

const DEFAULT_CLOCK: StatusHoldClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
};

const unrefTimer = (id: ReturnType<typeof setTimeout>): void => {
  (id as unknown as { unref?: () => void }).unref?.();
};

const normalize = (phrase: string | null): string | null =>
  phrase && phrase.trim() ? phrase : null;

/**
 * Holds each non-empty working status phrase for up to `holdMs` before promoting the latest
 * queued phrase. Non-working states (`busy === false`: idle, done, failed, or waiting on a
 * human decision card) bypass and clear the hold immediately with 0 ms delay.
 */
export function createStatusHold(
  holdMs = STATUS_HOLD_MS,
  options: StatusHoldOptions = {},
): StatusHold {
  const clock = options.clock ?? DEFAULT_CLOCK;
  const duration = Math.max(0, holdMs);
  let shown: string | null = null;
  let shownAt = 0;
  let queued: string | null = null;
  let wasBusy = false;
  let held = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const clearTimer = () => {
    if (timer !== null) {
      clock.clearTimeout(timer);
      timer = null;
    }
  };

  const reset = () => {
    clearTimer();
    queued = null;
    shown = null;
    shownAt = 0;
    wasBusy = false;
    held = false;
  };

  const schedule = (waitMs: number) => {
    if (timer !== null || disposed) return;
    timer = clock.setTimeout(() => {
      timer = null;
      if (disposed || !wasBusy || queued === null) return;
      shown = queued;
      queued = null;
      held = true;
      shownAt = clock.now();
      options.onChange?.(shown);
    }, Math.max(0, waitMs));
    unrefTimer(timer);
  };

  return {
    update(rawPhrase, busy, updateOptions) {
      if (disposed) return null;
      const phrase = normalize(rawPhrase);
      if (!busy) {
        clearTimer();
        queued = null;
        shownAt = 0;
        wasBusy = false;
        held = false;
        shown = phrase;
        return shown;
      }

      const now = clock.now();
      const shouldHold = updateOptions?.hold !== false;
      if (!wasBusy || shown === null || !held) {
        wasBusy = true;
        clearTimer();
        queued = null;
        shown = phrase;
        held = phrase !== null && shouldHold;
        shownAt = held ? now : 0;
        return shown;
      }

      if (phrase === null) {
        if (now - shownAt >= duration) {
          clearTimer();
          queued = null;
          shown = null;
          shownAt = 0;
          held = false;
        }
        return shown;
      }

      if (phrase === shown) {
        clearTimer();
        queued = null;
        return shown;
      }

      const elapsed = now - shownAt;
      if (elapsed >= duration) {
        clearTimer();
        queued = null;
        shown = phrase;
        held = shouldHold;
        shownAt = held ? now : 0;
        return shown;
      }

      queued = phrase;
      schedule(duration - elapsed);
      return shown;
    },
    current: () => shown,
    pending: () => queued,
    clear: reset,
    dispose() {
      disposed = true;
      reset();
    },
  };
}

/** Manages one calm status hold per active session key, disposing removed sessions automatically. */
export function createSessionStatusHolds(
  holdMs = STATUS_HOLD_MS,
  onChange?: () => void,
  clock?: StatusHoldClock,
): SessionStatusHolds {
  const holds = new Map<string, StatusHold>();

  return {
    sync(entries) {
      const live = new Set<string>();
      for (const entry of entries) {
        live.add(entry.key);
        let hold = holds.get(entry.key);
        if (!hold) {
          hold = createStatusHold(holdMs, {
            clock,
            onChange: () => onChange?.(),
          });
          holds.set(entry.key, hold);
        }
        hold.update(entry.phrase, entry.busy, { hold: entry.hold });
      }
      for (const [key, hold] of holds) {
        if (!live.has(key)) {
          hold.dispose();
          holds.delete(key);
        }
      }
    },
    get: (key) => holds.get(key)?.current() ?? null,
    dispose() {
      for (const hold of holds.values()) hold.dispose();
      holds.clear();
    },
  };
}
