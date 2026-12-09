// run: a stride in place, each warrior carrying its gear its own way. done: one signature each.
const RUN = {
};

function runFrames(s) {
  if (s.k) return runFrames({ ...s, k: 0 }).map((f) => scaleFrame(f, s.k));
  const base = s.extra ?? {}, bob = { above: s.top, by: 1 }, up = s.hem ? 1 : 3;
  const speed = [["trail", -1, 14, 3, 14, "#55545f"], ["trail", 0, 22, 3, 22, "#55545f"]];
  // Passing frames lift one foot high and carry it; contact frames plant both feet a stride apart.
  const spread = [{ ...s.back, dx: -1 }, { ...s.front, dx: 1 }];
  return [
    { ...base, lean: 1, legs: [{ ...s.back, dx: -2, dy: -up }, { ...s.front, dx: 1 }], bob, hem: s.hem && { rows: s.hem, dx: -1 }, vfx: speed, ms: 110 },
    { ...base, lean: 1, legs: spread, vfx: [["puff", s.dust[0] - 2, 34, 2]], ms: 90 },
    { ...base, lean: 1, legs: [{ ...s.back, dx: -1 }, { ...s.front, dx: 2, dy: -up }], bob, hem: s.hem && { rows: s.hem, dx: 1 }, vfx: speed, ms: 110 },
    { ...base, lean: 1, legs: spread, vfx: [["puff", s.dust[1] + 2, 34, 2]], ms: 90 },
  ];
}


const DONE = {
};
