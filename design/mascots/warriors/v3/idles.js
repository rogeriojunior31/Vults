// Idle: they do not fly, so standing still is where each one shows who they are. A few seconds of
// breathing, then one habit of their own, then breathing again. The tile is CW wide: nothing past it.
const BREATH = [{ ms: 1500 }, { band: 1, ms: 700 }, { ms: 900 }, { blink: 1, ms: 120 }, { ms: 700 }];
const idleOf = (habit) => [...BREATH, ...habit, { band: 1, ms: 700 }, { ms: 600 }];

const IDLE = {
};

// Sleep: each one dozes the way they would. Nothing past the CW tile.
const Z = (tx, ty) => [["zs", tx + 6, ty + 4]], ZZ = (tx, ty) => [["zs", tx + 6, ty + 4], ["z", tx + 9, ty - 1]];
const SLEEP = {
};

// Approval: each one turns to us and waits for our answer in their own way, the "!" always above.
const B = (tx, ty) => ["bang", tx + 1, ty];
const APPROVAL = {
};

// Search: each one hunts for something the way they would.
const L = (x, y, r) => ({ x, y, r, c: "#ffa040" });
const SEARCH = {
};

// Fail: what went wrong happens in their own hands, they lose it (shaking, the red mark), and they
// end on the ground. The clip loops, so the fall is quick and the time down is long.
const SHAKE = (f, n, ms) => Array.from({ length: n }, (_, i) => ({ ...f, dx: i % 2 ? 1 : -1, ms }));
const DOWN = (tx, ty, f) => [
  { ...f, fx: [["drop", tx + 7, ty + 9]], ms: 1300 },
  { ...f, blink: 1, fx: [["drop", tx + 7, ty + 10]], ms: 140 },
  { ...f, ms: 1000 },
  ...SHAKE({ ...f, fx: [["vein", tx + 8, ty + 4]] }, 4, 70),
  { ...f, ms: 900 },
];
const CRACK = ["dots", "#a39a80", 15, 10, 15, 11, 14, 12, 14, 13, 15, 14, 16, 15, 16, 16, 15, 18, 15, 19, 16, 20, 17, 21, 17, 22];
const FAIL = {
};

// Hello: each one greets us in their own manner.
const HELLO = {
};
