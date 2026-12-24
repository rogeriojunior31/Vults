# A new warrior: structure and rules

A warrior lives in two places in this folder: his **body** (a `WARRIORS.push` in the era's file) and his
**clips** (his own `<name>.js`). `template-warrior.js` beside this file is an annotated skeleton of both;
copy it, never load it as it is (it is not in `build.sh`).

## The files

| What | Where | Example |
|---|---|---|
| Shared engine (never edit for one warrior) | `core.js` (RAMPS, `G`, `flat`, WARRIORS), `anim.js` (pose, render, `clipSetOf`: every clip of a warrior, for the page and the exporter), `weapons.js`, `actions.js` (drawn arms, limbs, fists), `moves.js` (`mergeOf` for a frame from parts, `keyFrames` and `mixPose` for a clip from key poses, `rowsOf` for a body drawn as text), `idles.js`, `flock.js`, `transform.js`, `finish.js` (every flight, last) | |
| His body | the era's file: Era I/II in `core.js`, Era III `crypt.js`, Era IV `guns.js`, Era V `techno.js` | `crypt.js`, "Barrow Revenant" |
| His clips | `<name>.js`, one block `{ const NAME = "..."; ... }` | `revenant.js`, `headsman.js` |
| Build order | `build.sh`: his `.js` goes after the era's body file and before `finish.js` (which turns every flight into the bird, then runs `AFTER_FLY`) | `crypt.js necro.js lich.js revenant.js ...` |
| Page text | `page.html`, the era's `<p class="sub">` | |
| App sheet | written by `node export.mjs` to `ui/src/character/casts/warriors/<id>.json` | `revenant.json` |
| App member | written to `ui/src/character/casts/warriors/cast.json` (and his sheet pinned in `pack.json`) by `node export.mjs`, in the app once it rebuilds; his label's translations in `ui/src/i18n/{pt-BR,es,zh}.ts` | `"revenant"` |

His `id` is written in his entry (`id: "revenant", name: "Barrow Revenant"`; look `warrior-revenant`), by
convention the last word of his name, lower case; `scripts/check-warriors.mjs` checks `cast.json` agrees.
A new member in `cast.json` also needs the look list in `ui/src/view.gen.ts` regenerated:
`VULTS_REGEN=1 cargo test -p vults-core view_ts` (crates/core/build.rs reads `cast.json`).
A warrior who leaves, or another who takes his place: add his look to `cast.json`'s `retired`, with `now`
set to the newcomer's look (or left out: the bird, bare), so a profile saved with him still loads.

## The body

```js
WARRIORS.push({
  name: NAME, species: "Cape vulture", waist: 25, era: 3,   // waist: rows above it bob with `band`/`lean`
  // size: [40, 48], k: 4 / 3,                              // Era II brutes only; default 30 x 36
  regions: { c: flat("#hex"), r: "bone", t: { ramp: "bone", tone: 3 } },  // char -> colour
  marks: [], glints: [],
  rows: G([ "....YkUN", ... ]),                             // profile, facing right
  views: { front: G([...]), bare: G([...]) },              // optional: turned to you, weapon away
});
```

- One char per region. **Never a digit** (`G` reads digits as run lengths). `.` is empty.
- Hand-shade it: light from the upper left, 2 to 4 flat tones per material, a lit edge on top, the
  crevice darkest. The ink outline is added by the engine: do not draw one.
- Give every part that moves on its own its own chars (an arm `AZTM`, a jaw, the gear), so a clip can
  `drop`, move or recolour it without touching the rest.
- Rows are at most `size[0]` wide and `size[1]` tall; trailing dots can be left off.

## ANIM and IDLE (beside the body)

```js
ANIM[NAME] = {
  head: { chars: "YUNhoOe", rows: [0, 16], cols: [8, 28] },  // what `head: [dx, dy]` moves (every view)
  eyes: { chars: "e", to: "O" },                              // `blink` paints these chars as `to`
  glow: { e: "#d2fff2" },                                     // `glow: 1` recolours these
  top: [17, -1],                                              // where the generic marks (! ?) sit
  gear: { chars: "LwWv", rows: [0, 35], cols: [0, 29] },      // what `gear: [dx, dy]` moves
  work: [ {...frames} ],                                      // edit and run loops
};
IDLE[NAME] = idleOf([ /* his habit: 4 to 8 frames */ ]);
```

## The clips (his `<name>.js`)

Every warrior fills all of these; the exporter fails on a missing one.

| Container | Clip (what the island plays it for) |
|---|---|
| `ACTIONS[NAME]` | `signature`: his attack, wide (up to 34 cells past him) |
| `RUN[NAME]` | `run`: `{ back, front, top, dust }`, his two feet as boxes |
| `DONE`, `SLEEP`, `APPROVAL`, `SEARCH`, `FAIL`, `HELLO` | done, sleep, approval, search, fail, hello (and wake) |
| `UNIQUE[NAME]` | think, read, question, listen, speak, swallow, preen, startle, sun, threat, gape, fly, edit, plan, subagent, web, dance |
| `Object.assign(UNIQUE[NAME], {...})` | heavy, stumble, yawn (before sleep), stopped, waiting, celebrate, cops, hurry, crew1, crew2, crew3 |
| `BIRDS[NAME]` | the flock bird he turns into: `{ id, edge, essence, trail, colours, marks, aura }` |
| `HEADS[NAME]` | a small head for lists: `{ rows, pal }` |
| `WEAPONS[NAME]` | optional: `{ name, chars, cols, pivot, angle }` |

His `fly` is only the take-off: `finish.js`, last in `build.sh`, turns every warrior's into the bird and
back. To change the finished flight (wings beating until the change), set `AFTER_FLY[NAME] = (fly) => ...`.

### A frame

```js
{ ms: 160,                         // every frame has its time
  head: [dx, dy], gear: [dx, dy],  // move ANIM's head or gear
  loose: [dx, dy],                 // the gear over a view without it: use it when the gear leaves the body it covers
  dx, dy, lean, band,              // whole body; band/lean only above the waist
  blink: 1, glow: 1, recolor: { e: "#fff" },
  side: "front",                   // a view from `views`
  moves: [{ chars, rows, cols, dx, dy }],      // any part, by its chars in a box
  drop: { chars, rows, cols },     // takes a part out (then draw it elsewhere)
  draw: [["arm", sx, sy, hx, hy, "ramp"], ["hand", hx, hy, "ramp"]],  // drawn limbs (actions.js)
  sink: { above: 27, by: 4 },      // kneel: the body above a row drops onto the legs
  legs: [{ rows, cols, dy }],      // feet for steps and jigs
  vfx: [["dots", "#hex", x, y, ...], ["trail", x0, y0, x1, y1, "#hex"], ["burst", x, y, r, "#hex"], ...pix(x, y, rows, pal)],
  fx: [["bang"|"ask"|"zs"|"z"|"talk"|"spark"|"drop"|"dizzy", x, y, "#hex"]],  // marks; the island draws its own
  lamp: { x, y, r, c } }
```

A small `P(...frames)` that merges frames (and concatenates `drop`, `draw`, `vfx`, `fx`, `moves`) keeps
the clips short: see the top of `revenant.js`.

## Rules

- **One warrior at a time.** Show him before building everything; refine until it is approved.
- **Every clip is his own**: it shows who he is (his weapon, his habit, his burden), never a generic
  pose with a different colour. The `crew` clips are his company, things of his own world.
- **The era's mood**: Era III is grim and dark (no stars, notes, hearts, green, blush, cute chicks).
- **Drawn arms over the body** need a ramp with a dark edge (`revB` in `crypt.js`), or bone on bone and
  wood on wood disappear.
- A part that leaves the body (`drop`) must come back by the clip's end, or the loop jumps.
- Keep within the tile: `CW` wide (`AW` for actions and crew), no ink above the pill's 33 rows except
  loose marks.
- English in code and comments; comments say why. Never name the project this one derives from.

## Build and check

```
bash build.sh                 # index.html (the published page) and the era previews
node export.mjs               # the app's sheets; it lists every warrior and fails on a missing clip
node ../../../../scripts/check-warriors.mjs   # clips, effects, tile, weapon, and sheets up to date
```

Then look at the frames (the page, or a still per clip at 6x), publish the page for review, and only
after approval: `scripts/check-brand.sh`, `scripts/check-english.sh`, commit.
