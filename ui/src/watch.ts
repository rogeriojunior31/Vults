// Centralized Tauri event subscription and sequenced snapshot-vs-delta race protection.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface Sequenced<T> {
  seq: number;
  value: T;
}

export type Dispose = () => void;

function mountDisposable(
  start: (isDisposed: () => boolean) => Promise<Dispose>,
): Dispose {
  let disposed = false;
  let unlisten: Dispose | null = null;

  // Swallow rejections so closing windows never surface unhandled promise errors.
  start(() => disposed).then(
    (fn) => {
      if (disposed) {
        fn();
        return;
      }
      unlisten = fn;
    },
    () => {},
  );

  return () => {
    if (disposed) return;
    disposed = true;
    if (unlisten) {
      const fn = unlisten;
      unlisten = null;
      fn();
    }
  };
}

/**
 * Subscribes before reading the initial snapshot, drops stale or duplicate frames (`seq <= appliedSeq`),
 * and guarantees immediate cleanup when disposed while registration or snapshot reads are in flight.
 */
export function watchWith<T>(
  subscribe: (cb: (frame: Sequenced<T>) => void) => Promise<Dispose>,
  snapshot: () => Promise<Sequenced<T>>,
  apply: (value: T, seq: number) => void,
): Dispose {
  let appliedSeq = 0;

  return mountDisposable((isDisposed) => {
    const deliver = (frame: Sequenced<T>): void => {
      if (isDisposed() || frame.seq <= appliedSeq) return;
      appliedSeq = frame.seq;
      apply(frame.value, frame.seq);
    };

    return subscribe(deliver).then((fn) => {
      if (!isDisposed()) {
        snapshot().then(deliver, () => {});
      }
      return fn;
    });
  });
}

/** Subscribes to a Tauri event and returns the raw registration promise for callers that await readiness. */
export function listenEvent<T>(
  event: string,
  cb: (payload: T) => void,
): Promise<Dispose> {
  return listen<T>(event, (e) => cb(e.payload));
}

/** Subscribes to a Tauri event with synchronous disposal. */
export function onEvent<T>(event: string, cb: (payload: T) => void): Dispose {
  return mountDisposable((isDisposed) =>
    listen<T>(event, (e) => {
      if (!isDisposed()) cb(e.payload);
    }),
  );
}

/**
 * Subscribes to an unsequenced event before reading its initial snapshot so a delayed initial read
 * can never overwrite a live update that arrived first.
 */
export function watchSnapshot<T>(
  event: string,
  readInitial: () => Promise<T | null>,
  cb: (value: T) => void,
): Dispose {
  type Slot = { present: false } | { present: true; value: T };
  let liveSeq = 1;

  return watchWith<Slot>(
    (deliver) =>
      listen<T>(event, (e) => {
        liveSeq += 1;
        deliver({ seq: liveSeq, value: { present: true, value: e.payload } });
      }),
    async () => {
      const value = await readInitial();
      return value === null
        ? { seq: 0, value: { present: false } }
        : { seq: 1, value: { present: true, value } };
    },
    (slot) => {
      if (slot.present) cb(slot.value);
    },
  );
}

/** Subscribes to a `Watched<T>` event and reads its sequenced initial snapshot via `invoke`. */
export function watchSequenced<T>(
  event: string,
  readCommand: string,
  cb: (value: T) => void,
  args?: Record<string, unknown>,
): Dispose {
  return watchWith<T>(
    (deliver) => listen<Sequenced<T>>(event, (e) => deliver(e.payload)),
    () => invoke<Sequenced<T>>(readCommand, args),
    (value) => cb(value),
  );
}
