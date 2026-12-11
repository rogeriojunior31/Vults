// A frame made of parts, as every warrior builds his: a later part wins a field, but the listed
// fields (drop, draw, vfx...) add up, and with `deep` the recolors merge too.
function mergeOf(lists, deep) {
  return (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of lists) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    if (deep && (a.recolor || p.recolor)) o.recolor = { ...a.recolor, ...p.recolor };
    return o;
  }, {});
}

// run: a stride in place, each warrior carrying its gear its own way. done: one signature each.
const RUN = {
};

// A body drawn as text rows ("." empty) into the run-length rows core.js reads: "3a b" is "aaab". A row
// wider than the 30 x 36 grid throws, so a stray cell never shifts a row silently.
function rowsOf(lines) {
  return lines.map((s) => {
    if (s.length > 30) throw new Error("width " + s.length + " " + s);
    return (s.replace(/\.+$/, "").match(/(.)\1*/g) ?? []).map((m) => (m.length > 1 ? m.length : "") + m[0]).join(" ");
  });
}

// Half way between two key poses: a hand's [x, y, sprite] (or one number) eased by t, its sprite the
// nearer key's; a side with no key uses `rest`.
function mixPose(a, b, t, rest) {
  if (!a && !b) return undefined;
  const p = a ?? rest, q = b ?? rest;
  if (typeof p === "number" || typeof q === "number") return Math.round((p ?? 0) + ((q ?? 0) - (p ?? 0)) * t);
  return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t), t < 0.5 ? p[2] : q[2]];
}

// A clip from key poses, each drawn by F: a key with `in` gets the frames `between(prev, key)` makes
// before it (a loop's first key comes from its last).
function keyFrames(loop, ks, F, between) {
  const out = [];
  ks.forEach((k, i) => {
    const prev = i ? ks[i - 1] : loop ? ks.at(-1) : null;
    if (prev && k.in) out.push(...between(prev, k));
    const { in: _n, inMs: _m, ...pose } = k;
    out.push(F(pose));
  });
  return { loop, frames: out };
}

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
