import type { ChatMention, SteerOutcome } from "../bridge";
import { Clock } from "../clock";
import { tk } from "../i18n";

/** Pressing Enter a second time within this window on an empty composer steers the newly queued item. */
export const DOUBLE_ENTER_WINDOW_MS = 1_500;
export const STEER_HINT_SENTENCE = tk("Press Enter again to send into this reply");
export const STEER_INDETERMINATE_SENTENCE = tk(
  "Sent as the reply ended; check whether it was answered before sending again.",
);
export const STEER_REFUSED_SENTENCE = tk(
  "Zeca can't read it now: it stays queued for after his reply.",
);

export interface QueuedChatItem {
  text: string;
  files: string[];
  mentions: ChatMention[];
  plan_mode?: boolean;
}

export interface SteerControllerDeps {
  getQueued: () => QueuedChatItem[];
  setQueued: (items: QueuedChatItem[]) => void;
  isBusy: () => boolean;
  canSteer: () => boolean;
  getGeneration: () => number | undefined;
  steer: (text: string, generation?: number) => Promise<SteerOutcome>;
  onQueueChanged: () => void;
  onIndeterminate: (messageKey: string) => void;
  onRefused: (messageKey: string) => void;
  onLateRefused?: (endKind: "done" | "stopped" | "error") => void;
  now?: () => number;
  scheduleHintExpire?: (delayMs: number, cb: () => void) => number;
  cancelHintExpire?: (handle: number) => void;
}

export interface SteerController {
  noteEnqueued: (item: QueuedChatItem, nowMs?: number) => void;
  cancelDoubleEnter: () => void;
  isDoubleEnterArmed: (item: QueuedChatItem, nowMs?: number) => boolean;
  canDoubleEnter: (draftText: string, hasFiles?: boolean, nowMs?: number) => boolean;
  tryDoubleEnter: (draftText: string, hasFiles?: boolean, nowMs?: number) => Promise<SteerOutcome | null>;
  steerAt: (index: number) => Promise<SteerOutcome | null>;
  handleSteeredEvent: (text: string) => void;
  handleTurnEnded: (kind: "done" | "stopped" | "error") => boolean;
  noteTurnStarted: () => void;
  reset: () => void;
  dispose: () => void;
}

export function isItemSteerable(item: QueuedChatItem): boolean {
  return !!item.text && !item.files.length && !item.mentions.length;
}

/** Coordinates mid-turn steering, double-Enter within 1.5 s, and tri-state SteerOutcome handling. */
export function createSteerController(deps: SteerControllerDeps): SteerController {
  const now = deps.now ?? (() => Clock.now());
  const schedule = deps.scheduleHintExpire ?? (typeof window !== "undefined" ? (ms, cb) => window.setTimeout(cb, ms) : undefined);
  const cancel = deps.cancelHintExpire ?? (typeof window !== "undefined" ? (id) => window.clearTimeout(id) : undefined);
  let lastEnqueued: { item: QueuedChatItem; at: number } | null = null;
  let hintTimer: number | undefined;
  let steering: string[] = [];
  let inFlight: { text: string; confirmedByEvent: boolean }[] = [];
  let lastTurnEnd: "done" | "stopped" | "error" | null = null;

  const clearHintTimer = () => {
    if (hintTimer === undefined) return;
    cancel?.(hintTimer);
    hintTimer = undefined;
  };

  const isDoubleEnterArmed = (item: QueuedChatItem, nowMs = now()): boolean => {
    if (!lastEnqueued || lastEnqueued.item !== item) return false;
    if (!deps.isBusy() || !deps.canSteer() || !isItemSteerable(item)) return false;
    return nowMs - lastEnqueued.at <= DOUBLE_ENTER_WINDOW_MS;
  };

  const canDoubleEnter = (draftText: string, hasFiles = false, nowMs = now()): boolean => {
    if (draftText.length > 0 || hasFiles || !lastEnqueued) return false;
    if (!isDoubleEnterArmed(lastEnqueued.item, nowMs)) return false;
    return deps.getQueued().includes(lastEnqueued.item);
  };

  const steerAt = async (index: number): Promise<SteerOutcome | null> => {
    const queued = deps.getQueued();
    const item = queued[index];
    if (!item || !deps.isBusy() || !deps.canSteer() || !isItemSteerable(item)) return null;
    if (lastEnqueued?.item === item) {
      lastEnqueued = null;
      clearHintTimer();
    }
    const next = [...queued];
    next.splice(index, 1);
    deps.setQueued(next);
    deps.onQueueChanged();
    const flight = { text: item.text, confirmedByEvent: false };
    inFlight.push(flight);
    const outcome = await deps.steer(item.text, deps.getGeneration()).catch((): SteerOutcome => "refused");
    const flightAt = inFlight.indexOf(flight);
    if (flightAt >= 0) inFlight.splice(flightAt, 1);

    if (outcome === "steered") {
      if (!flight.confirmedByEvent) {
        if (deps.isBusy()) steering.push(item.text);
        else if (lastTurnEnd === "stopped") {
          deps.setQueued([item, ...deps.getQueued()]);
          deps.onQueueChanged();
          deps.onLateRefused?.("stopped");
        }
      }
      return "steered";
    }
    if (outcome === "refused") {
      const current = [...deps.getQueued()];
      current.splice(Math.min(index, current.length), 0, item);
      deps.setQueued(current);
      deps.onQueueChanged();
      deps.onRefused(STEER_REFUSED_SENTENCE);
      if (!deps.isBusy() && lastTurnEnd) deps.onLateRefused?.(lastTurnEnd);
      return "refused";
    }
    // Indeterminate: never re-queue so a command or instruction can never run twice.
    deps.onIndeterminate(STEER_INDETERMINATE_SENTENCE);
    return "indeterminate";
  };

  return {
    noteEnqueued(item, nowMs = now()) {
      clearHintTimer();
      if (deps.isBusy() && deps.canSteer() && isItemSteerable(item)) {
        lastEnqueued = { item, at: nowMs };
        if (schedule) {
          hintTimer = schedule(DOUBLE_ENTER_WINDOW_MS + 10, () => {
            hintTimer = undefined;
            if (lastEnqueued && now() - lastEnqueued.at > DOUBLE_ENTER_WINDOW_MS) {
              lastEnqueued = null;
              deps.onQueueChanged();
            }
          });
        }
      } else {
        lastEnqueued = null;
      }
    },
    cancelDoubleEnter() {
      if (!lastEnqueued) return;
      lastEnqueued = null;
      clearHintTimer();
      deps.onQueueChanged();
    },
    isDoubleEnterArmed,
    canDoubleEnter,
    tryDoubleEnter(draftText, hasFiles = false, nowMs = now()) {
      if (!canDoubleEnter(draftText, hasFiles, nowMs)) return Promise.resolve(null);
      const candidate = lastEnqueued!.item;
      lastEnqueued = null;
      clearHintTimer();
      const idx = deps.getQueued().indexOf(candidate);
      return idx >= 0 ? steerAt(idx) : Promise.resolve(null);
    },
    steerAt,
    handleSteeredEvent(text) {
      const idx = steering.indexOf(text);
      if (idx >= 0) {
        steering.splice(idx, 1);
        return;
      }
      const flight = inFlight.find(f => f.text === text && !f.confirmedByEvent);
      if (flight) flight.confirmedByEvent = true;
    },
    handleTurnEnded(kind) {
      lastTurnEnd = kind;
      lastEnqueued = null;
      clearHintTimer();
      if (!steering.length) return false;
      const back = steering.map(text => ({ text, files: [], mentions: [] }));
      steering = [];
      deps.setQueued([...back, ...deps.getQueued()]);
      return true;
    },
    noteTurnStarted() {
      lastTurnEnd = null;
    },
    reset() {
      lastEnqueued = null;
      clearHintTimer();
      steering = [];
      inFlight = [];
      lastTurnEnd = null;
    },
    dispose() {
      clearHintTimer();
    },
  };
}
