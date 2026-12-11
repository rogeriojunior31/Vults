// A skeleton for a new warrior (NEW-WARRIOR.md). Not in build.sh: copy the two halves to their files.
// Replace every "Name", char and colour; keep each comment that says why, drop the rest.

// ── Half 1: his body, in the era's file (crypt.js for Era III, core.js for Era I/II...) ──
{
  const NAME = "Grave Example";
  WARRIORS.push({
    name: NAME, species: "Cape vulture", waist: 24, era: 3,
    regions: {
      // the head: edge light to crevice, the eye
      h: flat("#e8e2cc"), o: flat("#d8d0b8"), O: flat("#b4aa8c"), P: flat("#5e5444"), k: flat("#0c0a10"), e: flat("#6af0c8"),
      // the arm that moves on its own (its own chars, so a clip can lift it off)
      A: flat("#d8d0b8"), Z: flat("#b4aa8c"),
      // the gear (what `gear` moves)
      w: flat("#5a4632"), W: flat("#46362a"),
    },
    marks: [],
    glints: [],
    // In profile, facing right; 30 x 36 (Era II: 40 x 48 with size and k). No digits as chars.
    rows: G([
      "..........hoo",
      ".........hoOOk",
      // ...
    ]),
    // Turned to you, for hello, approval, question, speak, stopped, celebrate, heavy.
    views: { front: G([/* ... */]) },
  });
  ANIM[NAME] = {
    head: { chars: "hoOPke", rows: [0, 16], cols: [8, 28] }, eyes: { chars: "e", to: "O" }, glow: { e: "#d2fff2" }, top: [17, -1],
    gear: { chars: "wW", rows: [0, 35], cols: [0, 29] },
    // Working: what his hands do while he edits or runs something.
    work: [{ ms: 300 }, { gear: [0, -1], ms: 160 }, { ms: 300 }],
  };
  // His habit at rest, between breaths.
  IDLE[NAME] = idleOf([{ head: [0, 1], ms: 300 }, { blink: 1, ms: 120 }, { ms: 300 }]);
}

// ── Half 2: his clips, in his own <name>.js (after the body's file in build.sh) ──
{
  const NAME = "Grave Example";
  const GF = "#6af0c8", GF2 = "#d2fff2", INK = "#0c0a10";
  // Merges frames; drop, draw, vfx, fx and moves add up instead of replacing each other.
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["drop", "draw", "vfx", "fx", "moves", "legs"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  const FR = { side: "front" };
  // His arm lifted off the body and drawn from the shoulder to a hand at (hx, hy).
  const ARM = (hx, hy) => ({ drop: { chars: "AZ", rows: [16, 23], cols: [12, 21] }, draw: [["arm", 13, 17, hx, hy, "bone"], ["hand", hx, hy, "bone"]] });
  const BACK = { rows: [29, 35], cols: [7, 11] }, FRONT = { rows: [28, 35], cols: [12, 17] };

  ACTIONS[NAME] = [P(ARM(20, 10), { ms: 200 }), P(ARM(24, 18), { lean: 1, vfx: [["burst", 30, 30, 3, GF]], ms: 120 }), { ms: 300 }];
  RUN[NAME] = { back: BACK, front: FRONT, top: 24, dust: [0, 6] };
  DONE[NAME] = [{ recolor: { e: GF2 }, ms: 300 }, { blink: 1, ms: 120 }, { ms: 400 }];
  APPROVAL[NAME] = [{ ...FR, head: [0, -1], glow: 1, ms: 300 }, { ...FR, blink: 1, ms: 140 }];
  SEARCH[NAME] = [P(ARM(20, 10), { head: [1, 0], ms: 300 }), P(ARM(20, 10), { head: [2, 0], ms: 300 })];
  FAIL[NAME] = [{ head: [0, 2], ms: 400 }, { head: [0, 3], fx: [["dizzy", 24, 4, GF]], ms: 900 }];
  HELLO[NAME] = [P(FR, { head: [1, 0], ms: 160 }), { ...FR, blink: 1, ms: 140 }, { ...FR, ms: 400 }];
  SLEEP[NAME] = [{ head: [0, 2], band: 1, fx: [["zs", 22, 4, GF]], ms: 1300 }, { head: [0, 2], band: 1, ms: 900 }];

  // One loop or one shot each: { loop, frames }. Every clip shows who he is.
  const one = (frames, loop = true) => ({ loop, frames });
  UNIQUE[NAME] = {
    think: one([{ ms: 400 }]), read: one([{ ms: 400 }]), question: one([{ ...FR, fx: [["ask", 20, -4, GF]], ms: 400 }]),
    listen: one([{ head: [1, 0], ms: 400 }]), speak: one([{ ...FR, fx: [["talk", 20, -5, GF]], ms: 300 }]),
    swallow: one([{ ms: 400 }], false), preen: one([{ ms: 400 }], false), startle: one([{ head: [0, -2], ms: 200 }], false),
    sun: one([{ ms: 400 }]), threat: one([{ glow: 1, ms: 300 }]), gape: one([{ ms: 400 }]),
    fly: one([{ ms: 180 }, { dy: -2, ms: 140 }, { dy: -5, ms: 160 }]),
    edit: one([{ ms: 400 }]), plan: one([{ ms: 400 }]), subagent: one([{ ms: 400 }]), web: one([{ ms: 400 }]),
    dance: one([0, 1, 2, 3].map((k) => ({ dx: k < 2 ? 1 : -1, legs: [{ ...(k % 2 ? BACK : FRONT), dy: -2 }], ms: 180 }))),
  };
  // His company: crew1, crew2, crew3 add one more each, beside him (AW wide).
  const mate = (x) => pix(x, 28, [".k.", "kkk", "k.k"], { k: INK });
  const crew = (n) => ({ loop: true, cw: AW, frames: [0, 1].map((f) => ({ vfx: [...mate(30 + f), ...(n >= 2 ? mate(40) : []), ...(n === 3 ? mate(50 - f) : [])], ms: 260 })) });
  Object.assign(UNIQUE[NAME], {
    heavy: one([{ ...FR, band: 1, ms: 400 }]), stumble: one([{ lean: 1, ms: 300 }, { ms: 300 }], false),
    yawn: one([{ head: [0, -1], ms: 500 }, { head: [0, 2], band: 1, ms: 800 }], false),
    stopped: one([{ ...FR, ms: 600 }], false), waiting: one([{ head: [0, 1], ms: 440 }]),
    celebrate: one([{ ...FR, dy: -1, glow: 1, ms: 210 }, { ...FR, ms: 400 }], false),
    cops: one([{ blink: 1, ms: 200 }]), hurry: one([{ dx: 1, ms: 140 }, { ms: 140 }]),
    crew1: crew(1), crew2: crew(2), crew3: crew(3),
  });

  // The flock bird he turns into when he flies, and his small head for lists.
  BIRDS[NAME] = { id: "gyps-coprotheres", edge: [GF], essence: [GF], trail: [GF], colours: () => ({}), marks: () => {}, aura: () => [] };
  HEADS[NAME] = { rows: [".hoo.", "hoOke", ".PP.."], pal: { h: "#e8e2cc", o: "#d8d0b8", O: "#b4aa8c", P: "#5e5444", k: INK, e: GF } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
