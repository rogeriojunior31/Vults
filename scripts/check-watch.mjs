// Deterministic race-protection checks for ui/src/watch.ts without a browser or Tauri runtime.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const out = await build({
  configFile: false,
  root,
  logLevel: "silent",
  build: {
    write: false,
    minify: false,
    lib: { entry: `${root}src/watch.ts`, formats: ["es"] },
  },
});
const chunk = out[0].output.find((part) => part.type === "chunk");
const { watchWith } = await import(
  `data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`
);

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const flush = () => new Promise((resolve) => setImmediate(resolve));

// 1. Normal snapshot (seq: 1) then live delta (seq: 2), followed by disposal.
{
  const sub = deferred();
  const snap = deferred();
  const applied = [];
  let listener = null;
  let unlistens = 0;

  const dispose = watchWith(
    (cb) => {
      listener = cb;
      return sub.promise;
    },
    () => snap.promise,
    (value, seq) => applied.push({ value, seq }),
  );

  sub.resolve(() => {
    unlistens += 1;
  });
  await flush();
  snap.resolve({ seq: 1, value: "initial" });
  await flush();
  assert.deepEqual(applied, [{ value: "initial", seq: 1 }]);

  listener({ seq: 2, value: "delta" });
  assert.deepEqual(applied, [
    { value: "initial", seq: 1 },
    { value: "delta", seq: 2 },
  ]);

  dispose();
  dispose();
  assert.equal(unlistens, 1);
  listener({ seq: 3, value: "after-dispose" });
  assert.equal(applied.length, 2, "events after dispose are ignored");
}

// 2. Live delta (seq: 2) arrives before slow initial snapshot (seq: 1) -> seq: 1 is dropped.
{
  const sub = deferred();
  const snap = deferred();
  const applied = [];
  let listener = null;

  const dispose = watchWith(
    (cb) => {
      listener = cb;
      return sub.promise;
    },
    () => snap.promise,
    (value, seq) => applied.push({ value, seq }),
  );

  sub.resolve(() => {});
  await flush();
  listener({ seq: 2, value: "live" });
  snap.resolve({ seq: 1, value: "stale-snapshot" });
  await flush();

  assert.deepEqual(
    applied,
    [{ value: "live", seq: 2 }],
    "stale snapshot must not overwrite newer live delta",
  );
  dispose();
}

// 2b. Live delta arrives even before subscribe() finishes resolving -> slow snapshot still dropped.
{
  const sub = deferred();
  const snap = deferred();
  const applied = [];
  let listener = null;

  const dispose = watchWith(
    (cb) => {
      listener = cb;
      return sub.promise;
    },
    () => snap.promise,
    (value, seq) => applied.push({ value, seq }),
  );

  listener({ seq: 2, value: "early-live" });
  sub.resolve(() => {});
  await flush();
  snap.resolve({ seq: 1, value: "stale-snapshot" });
  await flush();

  assert.deepEqual(applied, [{ value: "early-live", seq: 2 }]);
  dispose();
}

// 3. Duplicate and stale sequences (seq: 2 twice, then seq: 1) -> apply called once.
{
  const sub = deferred();
  const snap = deferred();
  const applied = [];
  let listener = null;

  const dispose = watchWith(
    (cb) => {
      listener = cb;
      return sub.promise;
    },
    () => snap.promise,
    (value, seq) => applied.push({ value, seq }),
  );

  sub.resolve(() => {});
  await flush();
  snap.resolve({ seq: 2, value: "v2" });
  await flush();
  listener({ seq: 2, value: "v2-dup" });
  listener({ seq: 1, value: "v1-stale" });

  assert.deepEqual(applied, [{ value: "v2", seq: 2 }]);
  dispose();
}

// 4a. dispose() called before subscribe() resolves -> unlisten called, snapshot & apply never called.
{
  const sub = deferred();
  const applied = [];
  let snapCalls = 0;
  let unlistens = 0;

  const dispose = watchWith(
    () => sub.promise,
    () => {
      snapCalls += 1;
      return Promise.resolve({ seq: 1, value: "never" });
    },
    (value, seq) => applied.push({ value, seq }),
  );

  dispose();
  sub.resolve(() => {
    unlistens += 1;
  });
  await flush();

  assert.equal(unlistens, 1, "unlisten must run once subscribe resolves after early dispose");
  assert.equal(snapCalls, 0, "snapshot must not be read after early dispose");
  assert.deepEqual(applied, []);
}

// 4b. dispose() called after subscribe() resolves but before snapshot() resolves.
{
  const sub = deferred();
  const snap = deferred();
  const applied = [];
  let unlistens = 0;

  const dispose = watchWith(
    () => sub.promise,
    () => snap.promise,
    (value, seq) => applied.push({ value, seq }),
  );

  sub.resolve(() => {
    unlistens += 1;
  });
  await flush();
  dispose();
  snap.resolve({ seq: 1, value: "late-snapshot" });
  await flush();

  assert.equal(unlistens, 1);
  assert.deepEqual(applied, [], "late snapshot must be ignored after dispose");
}

// 4c. Rejections on subscribe() or snapshot() are swallowed cleanly.
{
  const unhandled = [];
  const onUnhandled = (err) => unhandled.push(err);
  process.on("unhandledRejection", onUnhandled);

  const subFail = watchWith(
    () => Promise.reject(new Error("subscribe failed")),
    () => Promise.resolve({ seq: 1, value: "unused" }),
    () => assert.fail("apply must not run on subscribe failure"),
  );
  const snapFail = watchWith(
    () => Promise.resolve(() => {}),
    () => Promise.reject(new Error("snapshot failed")),
    () => assert.fail("apply must not run on snapshot failure"),
  );
  await flush();
  subFail();
  snapFail();
  process.off("unhandledRejection", onUnhandled);
  assert.deepEqual(unhandled, []);
}

console.log(
  "check-watch: ok (snapshot then delta, live delta ahead of slow snapshot, duplicate/stale seq dropped, early dispose and rejection cleanup)",
);
