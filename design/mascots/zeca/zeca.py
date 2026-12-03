#!/usr/bin/env python3
"""Zeca, the black vulture (Coragyps atratus): the source of his sprites.

Parts are palette-indexed pixel grids; clips are frames that stack parts at integer offsets,
so a head pose or a blink is drawn once and reused. Each clip follows a real behavior
(docs/contributing/animations.md). Run it after any change:

    design/mascots/zeca/zeca.py      # writes ui/src/character/zeca/zeca.json, clips.png, looks.png
                                     # and the tray icon's frames (app/icons/tray/)
"""
import json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[3]

PALETTE = {
    # One step above the island's own black, so he stays a black vulture and not a hole in it.
    "K": "#15141a", "B": "#25242d", "b": "#393744", "s": "#5c5968",
    "H": "#52525b", "h": "#80808a", "w": "#3d3d45",
    # The lit edge (light from above) and the deep shadow under the folded wing: the species derive
    # their own from their body color (ui/src/character/flock/index.ts).
    "i": "#787589", "d": "#1c1b22",
    # The eye: a black pupil in a dark brown iris (field guides give the black vulture a dark eye;
    # a near-white iris read as a stare), under a brow ridge a shade darker than the skin.
    "E": "#090706", "e": "#6b3f2a", "y": "#2e2e32", "N": "#17171b",
    "P": "#5f5c58", "p": "#d6ceb9", "R": "#2a1416",
    "L": "#c2c2c6", "l": "#8f8f95",
    "W": "#e2e3e8", "v": "#a6a7ae",
    # The hand's feather tips in the spread-wing pose and the stretch: pale on the black vulture (and
    # the Cathartes), dark on every other species (flock/index.ts), so they get their own letters.
    "j": "#e2e3e8", "z": "#a6a7ae",
    "-": "#3a3a40",
    "A": "#d97757",
    # Emotes: the island's state colors, so a mark over his head reads like the badge it echoes.
    "Y": "#f5a524", "C": "#22d3ee", "G": "#4ade80", "D": "#7cc4ff", "r": "#f4505e",
}

PARTS = {
  # Folded body, perched, facing right. Neck socket at (14, 4) where heads attach. Light from above
  # rims the hunched carpal shoulder (i), covert ranks step down into stacked primaries, and a short
  # squared tail projects behind the wingtips. The lit edge (i) and wing shadow (d) stay above row 11:
  # the king, Egyptian and palm-nut vultures recolor rows from 11 (14 for palm-nut) cell by cell.
  "body": [
    ".....KiiiiK.............",
    "....KiisbbiiK...........",
    "...KisbsbbbbiK..........",
    "...isbsbsbbbdBK.........",
    "..KisbsbsbbbdBBK........",
    "..isbsbbsbbbdbBB........",
    "..KisbsbsbbBdbBBB.......",
    "..BibsbbsbBdbbbBB.......",
    "..BBbsbbsBdbbbbBB.......",
    "..KBBsbsBdbbbbbBB.......",
    "...BBsbsBsbbbbBBB.......",
    "...KBBsBsbsbbbBBK.......",
    "...KBBbsBsbsbBBBK.......",
    "....KBBsBsbbBBBBK.......",
    "...KKBBBsBbbBBBK........",
    "...KBBKBBBBbBBK.........",
    "..KBBBK.KBBBBK..........",
    "..KBBK..................",
    "..KKK...................",
  ],
  # Feathers fluffed: cold, asleep, or threatened.
  "body_puff": [
    "....KiiiiiK.............",
    "...KiisbbbiiK...........",
    "..KisbsbbbbbiK..........",
    "..isbsbsbbbbdBK.........",
    ".KisbsbsbbbbdBBK........",
    ".isbsbbsbbbbbdbBB.......",
    ".KisbsbsbbbbBdbBBB......",
    ".BibsbbsbbbBdbbbBBK.....",
    ".BBbsbbsbbBdbbbbBBK.....",
    ".KBBsbsbbBdbbbbbBBK.....",
    "..BBsbsbbBsbbbbBBB......",
    "..KBBsbsBsbsbbbBBK......",
    "..KBBbbsBsbsbbBBBK......",
    "...KBBbsBsbbbBBBBK......",
    "..KKBBBBsBbbbBBBK.......",
    "..KBBKBBBBBbBBBK........",
    "..KBBBK.KBBBBK..........",
    "..KBBK..................",
    "..KKK...................",
  ],
  # Forward-pitched posture for active work (read, edit, run, search): shoulders lean over the wire
  # while the feet stay planted over (9, 17).
  "body_lean": [
    "......KiiiiK............",
    ".....KiisbbiiK..........",
    "....KisbsbbbbiK.........",
    "....isbsbsbbbdBK........",
    "...KisbsbsbbbdBBK.......",
    "...isbsbbsbbbdbBBK......",
    "...KisbsbsbbBdbBBB......",
    "...BibsbbsbBdbbbBBK.....",
    "...BBbsbbsBdbbbbBBK.....",
    "...KBBsbsBdbbbbbBB......",
    "....BBsbsBsbbbbBBB......",
    "...KKBBsBsbsbbbBBK......",
    "..KBBBBbsBsbsbBBK.......",
    ".KBBBKBBsBsbbBBBK.......",
    ".KBBKKBBBsBbbBBK........",
    ".KKK...KBBBBBBK.........",
    "........KBBBBK..........",
    "........................",
    "........................",
  ],
  # Small carpal shoulder wing-flick for tugs, shakes, preening and dance beats.
  "wing_flick": [
    "..KiiiK.....",
    ".KisbbiK....",
    "KisbsbbBK...",
    "KsbsbbbBK...",
    ".KsbbbBK....",
    "..KBBBK.....",
  ],
  # The agent's band at the base of the neck, in the accent color.
  "band": [
    ".A",
    "AA",
  ],
  # A wing raised over the back in a stretch: the primaries splay into separate fingers, the
  # leading edge is lit (i) and the flight feathers run along the trailing edge (s).
  "wing_up": [
    "W..W..W.......",
    "vW.vW.vW......",
    ".vWvvWvvWK....",
    "..vvWvvWbBK...",
    "..KvvWbbibBK..",
    "..KsvbbbbibBK.",
    "...KssbbbbibK.",
    "....KssbbbiBK.",
    ".....KssbbiBK.",
    "......KssbbBK.",
    ".......KKBBK..",
  ],


  "legs": [
    "L..L..",
    "Ll.Ll.",
    "LlLLlL",
  ],
  "legs_step": [
    "L...L.",
    "Ll..Ll",
    "LlL.LlL",
  ],
  "legs_grip": [
    ".L..L.",
    ".Ll.Ll",
    "LlLLlL",
  ],
  # Heads: 10x7 boxes; the neck joins the body at the box's bottom-left. A flat skull, the eye set
  # back over the gape under its brow (y), and a slim bill: dark skin (the cere, P, with the nostril
  # slit N) along most of it, only the horn tip pale (p), hooking down cleanly at the very end.
  "head": [
    "...hhhh...",
    ".hhHHHHh..",
    "hHHwHEeH..",
    "HHwHHHPNpp",
    "wHHHHwRPPp",
    ".wHHw....p",
  ],
  # Looking down: the same slim bill as the resting head, tipped down, the hook at the bottom.
  "head_down": [
    "..........",
    "..hhhh....",
    ".hhHHHh...",
    "hHHwHEeh..",
    "HHwHHHPNp.",
    ".wHHHwRPpp",
    "..wHw...pp",
    ".........p",
    "..........",
    "..........",
  ],
  "head_up": [
    "........pp",
    "..hhh..pp.",
    ".hHHHhNPp.",
    "hHHwEePP..",
    "HHwHHHR...",
    "wHHHHHw...",
    ".wHHw.....",
  ],
  "head_tilt": [
    "...hhh....",
    "..hHHHh...",
    ".hHHwEeH..",
    "hHHwHHPNpp",
    "wHHHHHRPPp",
    ".wHHHw...p",
    "..ww......",
  ],
  "head_hiss": [
    "...hhhh...",
    ".hhHHHHh..",
    "hHHwHEeH..",
    "HHwHHHPNpp",
    "wHHHHHRR.p",
    ".wHHHHPPp.",
    "..wHw.....",
  ],
  # Facing you, one eye at each edge of the face (a vulture's eyes look out to the sides), the
  # bill between them.
  "head_front": [
    "..hhhh..",
    ".yhHHhy.",
    ".EHHHHE.",
    ".HHPPHH.",
    "..wPPw..",
    "...pp...",
    "..wHHw..",
  ],
  "legs_front": [
    "L..L",
    "Ll.lL",
  ],
  # The stretch: one leg holds the wire, the other reaches back with the wing on its side.
  "legs_one": [
    "L.",
    "Ll",
    "LlL",
  ],
  "legs_back": [
    "....L",
    "...L.",
    "..L..",
    "LlL..",
  ],
  # One wing fanned down and back in the stretch, the hand open, its tips j and z.
  "stretch_wing": [
    "..........KKK.",
    "........KKbbiK",
    ".......KbbsbiK",
    "......KbbsbbBK",
    ".....KbbsbbBK.",
    "....KbsbbbBK..",
    "...KbsbbbBBK..",
    "..KbbbbBBBK...",
    ".KzbbBBzBK....",
    "KjzBzjzBK.....",
    "KzjzjzBK......",
    ".KjKzK.K......",
    "..K.K.........",
  ],
}

# The big vultures' body (the condors, the griffons, the cinereous, the lappet-faced, the bearded):
# tall and upright, the folded wrists hunched high behind the neck, long primaries hanging past the
# tail, a narrow chest. Only its outline is drawn: the shading inside follows the same rules as the
# body it replaces (flock/rig.ts `tallGrid`), because the species paint on them (the condor's white
# bars on the feather rows of 4 to 11, a chest down the right side, the griffons' dark flight
# feathers from row 16). Same anchors as Zeca's body (the neck socket at (14, 1)); the legs go TALL
# rows lower (`tallBody`).
TALL_OUTLINE = [
  ".......#####............",
  ".....#########..........",
  "....############........",
  "...##############.......",
  "..################......",
  "..################......",
  ".##################.....",
  ".##################.....",
  ".##################.....",
  ".##################.....",
  ".##################.....",
  "..#################.....",
  "..################......",
  "..################......",
  "...###############......",
  "...##############.......",
  "...##############.......",
  "...#############........",
  "....############........",
  "....###########.........",
  "...###########..........",
  "..############..........",
  "..#####.######..........",
  ".#####..#####...........",
  ".####...................",
  "####....................",
  "###.....................",
]
# The wing fold's diagonal (x + y), as on the computed body.
TALL_FOLD = 17

def _tall_shade(outline, lean=False):
    """Outline to body: the dark edge, the ring lit along the back, the fold's shadowed diagonal and
    the feather rows above it, as `tallGrid` shades its own."""
    inside = lambda x, y: 0 <= y < len(outline) and 0 <= x < len(outline[y]) and outline[y][x] == "#"
    rows = []
    for y, r in enumerate(outline):
        out = ""
        for x in range(len(r)):
            if not inside(x, y):
                out += "."
            elif not (inside(x - 1, y) and inside(x + 1, y) and inside(x, y - 1) and inside(x, y + 1)):
                out += "K"
            elif not (inside(x - 2, y) and inside(x + 2, y) and inside(x, y - 2)):
                out += "i" if x <= 11 and y < 14 and inside(x + 2, y) else "B"
            else:
                fold = TALL_FOLD + (1 if lean and y < 14 else 0)
                if x + y == fold and 4 <= y <= 14 and x < 14 + (1 if lean else 0):
                    out += "d"
                elif x < 14 and 2 < y < 19 and x + y < fold and (x - y + 40) % 5 == 0:
                    out += "s"
                else:
                    out += "b"
        rows.append(out)
    return rows

def _tall_puff(outline, top=1, bottom=21):
    """Fluffed: each row from `top` to `bottom` one cell wider on both sides."""
    out = []
    for y, r in enumerate(outline):
        if top <= y < bottom and "#" in r:
            a = r.index("#"); b = r.rindex("#")
            r = r[:max(0, a - 1)] + "#" * (min(len(r), b + 2) - max(0, a - 1)) + r[b + 2:]
        out.append(r)
    return out

def _tall_lean(outline, above=14):
    """Leaning over the wire: the rows above `above` one cell forward, the feet where they were."""
    return [("." + r[:-1]) if y < above else r for y, r in enumerate(outline)]

PARTS["tall_body"] = _tall_shade(TALL_OUTLINE)
PARTS["tall_body_puff"] = _tall_shade(_tall_puff(TALL_OUTLINE))
PARTS["tall_body_lean"] = _tall_shade(_tall_lean(TALL_OUTLINE), lean=True)


# Flight, seen from below and slightly behind, heading right: how a vulture looks in the sky.
# Broad wings with the pale underside of the primaries and splayed "fingers"; a short square tail.
def _sym(left, center):
    center = (center + ["."] * len(left))[:len(left)]
    return [l + c + l[::-1] for l, c in zip(left, center)]

# The body's middle column, from the top of the part (the head sits on rows 3-7).
_CENTER = list(".......KBbbbBBBK..")
# Articulated 4-phase flight: glide, wrist-folded upstroke recovery (_FOLD, an "M" silhouette with
# wrists lifted while outer primaries fold inward), open apex (_UP), and full-span power sweep (_DOWN).
_GLIDE = [
    "..................",
    "..................",
    "..................",
    "..................",
    "..................",
    "W.W.K.............",
    "vWvWKK............",
    ".vWvWvKKKK....KKKK",
    "..KvWvbbiiiKKKBBBB",
    "...Kvvbbbbiiiiibbb",
    "....KKbbbbbbbbbbbb",
    ".....Kbssbbbbbbbbb",
    "......KsssssssbBBB",
    ".......KsKsKsKKBBB",
    ".........K.K..KKBB",
    "...............KKK",
    "..................",
    "..................",
]

_FOLD = [
    "..................",
    "..................",
    "........KKK.......",
    ".......KiiiKK.....",
    "......KibbbiiK....",
    ".....KibbbbbbiKK..",
    "...K.KvbbbbbbbbiKK",
    "...WvKvvbbbbbbbBBB",
    "...vWvKssbbbbbbbbb",
    "....vWvKsssssbbbbb",
    ".....KvvKsKsKssBBB",
    "......K.K.K..KKBBB",
    "..............KKBB",
    "...............KKB",
    "...............KKB",
    "...............KKK",
    "..................",
    "..................",
]

_UP = [
    "W.................",
    "vW.W..............",
    ".vWvK.............",
    ".KvWvKK...........",
    "..KvvbiiKK........",
    "...KKbbbbiiKK.....",
    "....KbbbbbbiiKK...",
    ".....KbssbbbbiiKKK",
    "......KsssssbbbBBB",
    ".......KsKsKssbbbb",
    ".........K..KKsBBB",
    ".............KKBBB",
    "..............KKBB",
    "...............KKB",
    "...............KKB",
    "...............KKK",
    "..................",
    "..................",
]

_DOWN = [
    "..................",
    "..................",
    "..................",
    "..................",
    "..................",
    "..................",
    "..................",
    "..........KKKKKKKK",
    ".......KKKiiiiibbb",
    ".....KKiiibbbbbbbb",
    "...KKibbbbbbbbbbbb",
    "..KibbsbbbbbbbbBBB",
    ".KvWbsssssssbBBBBB",
    "KvWvWKsKsKsKKKBBBB",
    "W.vWv..K.K....KKBB",
    "W..W...........KKK",
    "..................",
    "..................",
]

# The gape (R) runs from the bill back under the eye, as on the perched head.
_FLY_HEAD = ["..hhh...", ".hHHHh..", ".HHHEePp", ".wHHHRPp", "..wHw..p"]

def _with_head(rows, head=_FLY_HEAD, x=16, y=3):
    grid = [list(r) for r in rows]
    for j, r in enumerate(head):
        for i, c in enumerate(r):
            if c != ".":
                grid[y + j][x + i] = c
    return ["".join(r) for r in grid]

PARTS.update({
    "fly_fold": _with_head(_sym(_FOLD, _CENTER)),
    "fly_up": _with_head(_sym(_UP, _CENTER)),
    "glide": _with_head(_sym(_GLIDE, _CENTER)),
    "fly_down": _with_head(_sym(_DOWN, _CENTER)),
})

def _tips(rows):
    """The hand's feather tips get their own letters (j, z): pale only on the species whose real
    primaries are (flock/species.ts `paleHand`), and a species' own white painted later is never
    touched."""
    return [r.replace("W", "j").replace("v", "z") for r in rows]

for _n in ("fly_fold", "fly_up", "glide", "fly_down", "wing_up"):
    PARTS[_n] = _tips(PARTS[_n])

# The brow ridge (y): the bare skin over the eye a shade darker. The heads above are drawn without
# it and get it here, by the same rule as flock/rig.ts `brow()`, which puts it back on a species'
# heads after the species has drawn its skin (from BARE, which zeca.json carries for that).
_PROFILE = ("head", "head_down", "head_up", "head_tilt", "head_hiss")
BARE = {n: PARTS[n] for n in _PROFILE}

def _brow(rows):
    out = [list(r) for r in rows]
    for y in range(1, len(rows)):
        for x, c in enumerate(rows[y]):
            if c in "Ee" and x < len(rows[y - 1]) and rows[y - 1][x] in "hH":
                out[y - 1][x] = "y"
    return ["".join(r) for r in out]

for _n in _PROFILE:
    PARTS[_n] = _brow(PARTS[_n])

def blink(rows):
    return [r.replace("E", "w").replace("e", "w") for r in rows]

for name in [n for n in PARTS if n.startswith("head")]:
    PARTS[name + ":blink"] = blink(PARTS[name])

def mirror(rows):
    w = max(len(r) for r in rows)
    return [r.ljust(w, ".")[::-1] for r in rows]

# Looking back the brow is behind the eye, out of sight: the head is the bare one, mirrored.
PARTS["head_back"] = mirror(BARE["head"])
PARTS["head_back:blink"] = blink(PARTS["head_back"])
PARTS["sleep_head"] = PARTS["head_back:blink"]

def _droop(rows, drop=2, core=(13, 19)):
    """The spread wings settling: each wing column sinks by its distance from the body, the tips
    `drop` rows; the part grows `drop` rows below so nothing is cut."""
    w = max(len(r) for r in rows)
    grid = [r.ljust(w, ".") for r in rows] + ["." * w] * drop
    out = [["."] * w for _ in grid]
    reach = max(core[0], w - core[1])
    for x in range(w):
        d = core[0] - x if x < core[0] else x - core[1] + 1 if x >= core[1] else 0
        k = round(drop * (max(0, d) / reach) ** 1.5)
        for y, row in enumerate(grid):
            if row[x] != "." and y + k < len(grid):
                out[y + k][x] = row[x]
    return ["".join(r) for r in out]

# ── The spread-wing pose (sunning), as vultures hold it ─────────────────────────────────────────
# Wrists highest, the hand hanging with the primaries splayed into fingers, the secondaries falling
# behind the arm, a round full body over the wing roots. One wing (the left) is drawn; the body is
# laid over its root from its half-widths, and the right half is the mirror. flock/rig.ts grows the
# same wing and body for each species (`spreadPose`): change both together.
SUN_WING = [
    "..........KKK...........",
    ".........KiiiKKK........",
    "........KibbbiiiKKK.....",
    ".......KibsbbsbbbiiiKK..",
    "......KibbsbbsbbsbbbbiK.",
    ".....KibbsbbsbbsbbsbbbK.",
    "....KibsbbsbbsbbsbbbbbK.",
    "...KBbbsbbsbbsbbbbbbbK..",
    "..KBzBbsbbsbbbbbbbbbK...",
    ".KBzjzBbbbbbbbbbbbbK....",
    "KBzjzjzBBBBBBBBBBBK.....",
    "KzjzjzKBKBKBKBKBK.......",
    "KBKzKBK.................",
    "KBKBKBK.................",
    ".K.K.K..................",
    "........................",
    "........................",
    "........................",
]
# The body's half width per row, out from the middle line: widest at the breast, a third down.
SUN_HALF = [0, 0, 2, 3, 4, 5, 6, 6, 6, 6, 6, 6, 5, 5, 4, 3, 2, 0]

def spread_pose(wing=SUN_WING, half=SUN_HALF):
    """The pose's grid: the body's cells over the wing's root (outline, flanks, scallops, a lit top,
    the thighs), then the right half mirrored. Returns the grid and the body's top and bottom rows."""
    w = len(wing[0])
    top = next(y for y, h in enumerate(half) if h)
    bottom = max(y for y, h in enumerate(half) if h)
    rows = []
    for y, r in enumerate(wing):
        a, hw = list(r), half[y]
        for k in range(hw):
            x = w - 1 - k
            edge = k == hw - 1 or (half[y - 1] if y else 0) <= k or (half[y + 1] if y + 1 < len(half) else 0) <= k
            t = (y - top) / (bottom - top)
            if edge:
                c = "K"
            elif k >= hw - 2:
                c = "B"
            elif t > 0.78:
                c = "B" if k < 1 else "b"
            elif t < 0.16:
                c = "i" if (k + y) % 2 else "b"
            else:
                c = "s" if (k + 2 * y) % 5 == 0 else "b"
            a[x] = c
        rows.append("".join(a))
    return [r + r[::-1] for r in rows], top, bottom

PARTS["sunning"], SUN_TOP, SUN_BOTTOM = spread_pose()
# The wing alone: flock/rig.ts grows it for a bigger species and lays the body over it again.
PARTS["sunning_wing"] = SUN_WING
SUN_MID = len(SUN_WING[0])
# The wings let down a little: the approval clip breathes between the two.
PARTS["sunning_low"] = _droop(PARTS["sunning"], core=(SUN_MID - 6, SUN_MID + 6))

# The 32 px tray icon keeps the narrow spread drawing: the pose above is 48 cells wide.
TRAY_SUNNING = [
    "...KBBBBK.....wHHw.....KBBBBK...",
    "..KBiisbbBBK.BBBBBB.KBBbbsiiBK..",
    ".KBibsbsbbbbBBbbbbBBbbbbsbsbiBK.",
    "KWBbsbsbsbbbdBbbbbBdbbbsbsbsbBWK",
    "KWvBbsbsbbbbdBbbbbBdbbbbsbsbBvWK",
    "KWWvBbbbbbbbbBbbbbBbbbbbbbbBvWWK",
    ".KWvWvBbbbbbBBbbbbBBbbbbbBvWvWK.",
    "..KWvWvBBBBK.BbbbbB.KBBBBvWvWK..",
    "...KvWKvK....KBbbBK....KvKWvK...",
    "....KK.KK.....KBBK.....KK.KK....",
]

# ── Clips ──────────────────────────────────────────────────────────────────────
# Perched frames are relative to the body's top-left; the head socket is (14, 1), the feet (9, 17).
HEAD = (14, 1)
FEET = (9, 17)

BAND = (13, 5)

def perch(head="head", hx=0, hy=0, body="body", legs="legs", dx=0, dy=0, under=(), extra=(), sink=0):
    # A breath: the body, band and head sink `sink` rows while the feet keep the wire.
    # Forward-leaning postures shift the neck socket and band one cell right.
    lean = 1 if body == "body_lean" else 0
    # Past one cell forward, a raised head leaves the body's dark edge between them and the neck
    # reads as cut (the head hung low under the breast, `slump`, is the one that may reach).
    if hx > 1 and hy < 4:
        raise ValueError(f"{head}: hx={hx} cuts the neck")
    layers = [*under, [body, 0, sink], [legs, FEET[0], FEET[1]], ["band", BAND[0] + lean, BAND[1] + sink],
              [head, HEAD[0] + lean + hx, HEAD[1] + hy + sink], *extra]
    return {"dx": dx, "dy": dy, "layers": layers}

# The spread-wing pose on the wire: the body's middle at x = 12 (the folded body's), the feet two
# rows over the wire, the agent's band in the middle of the breast. flock/rig.ts lays a species' pose
# out from the same numbers.
SUN_X = 12 - SUN_MID
SUN_Y = 19 - SUN_BOTTOM
SUN_HEAD_Y = SUN_Y + SUN_TOP - 4
SUN_FACE = {"front": (12 - 4, SUN_HEAD_Y - 1), "right": (12 - 2, SUN_HEAD_Y), "left": (12 - 9, SUN_HEAD_Y)}

def sun(ms, head, face="front", low=False):
    d = 1 if low else 0
    hx, hy = SUN_FACE[face]
    return {"ms": ms, "dx": 0, "dy": 0, "layers": [
        ["sunning_low" if low else "sunning", SUN_X, SUN_Y + d], ["band", 11, SUN_Y + SUN_TOP + 1 + d],
        [head, hx, hy + d], ["legs_front", 10, 18]]}

def tucked():
    """The sleeping frame: the eyes-shut head looking back (its own part, `sleep_head`, so a look
    can tell it apart) sits on the body's top row, before the body; flock/rig.ts `tuckSleep` places
    it the same way on any body."""
    body = PARTS["body_puff"]
    r0 = next(y for y, r in enumerate(body) if r.strip("."))
    a = len(body[r0]) - len(body[r0].lstrip("."))
    by = BAND[1] + 1
    edge = min(len(body[by + k].rstrip(".")) - 1 for k in range(1, 7))
    return {"dx": 0, "dy": 0, "layers": [
        ["sleep_head", a - 2, r0 - 3], ["body_puff", 0, 0], ["legs", FEET[0], FEET[1]],
        ["band", min(BAND[0], edge - 3), by]]}

def stretch(ms, wx, wy, head="head", hy=0):
    """One wing fanned down and back, the leg on its side reaching back with it."""
    return {"ms": ms, "dx": 0, "dy": 0, "layers": [
        ["body", 0, 0], ["legs_one", 12, 17], ["legs_back", 5, 16], ["band", BAND[0], BAND[1]],
        [head, HEAD[0], HEAD[1] + hy], ["stretch_wing", wx, wy]]}

def f(ms, frame):
    return {**frame, "ms": ms}

def crouch(sink, head="head", hx=0, hy=0, body="body_puff"):
    """A landing squash: the body sinks `sink` rows, wider (fluffed), onto bent legs that stay on
    the wire, drawn under it. Existing parts only, so every species rig and look applies."""
    return {"dx": 0, "dy": sink, "layers": [["legs_grip", FEET[0], FEET[1] - sink], [body, 0, 0],
                                            ["band", BAND[0], BAND[1]], [head, HEAD[0] + hx, HEAD[1] + hy]]}

def slump(head="head_down", sink=1):
    """Dejected: the head hung below the breast, a wing let down beside the legs. Existing parts
    only, so every species rig and look applies."""
    return perch(head, hx=2, hy=6, sink=sink, extra=[["stretch_wing", 1, 7]])

CLIPS = {
  # Watching: long holds, double-blink, eased breathing, a shuffle of the feet, a look back over
  # the shoulder, and a preening bout that flicks the shoulder feathers.
  "idle": {"loop": True, "frames": [
    f(1650, perch()), f(95, perch("head:blink")), f(140, perch()), f(95, perch("head:blink")), f(980, perch()),
    f(260, perch(sink=1)), f(180, perch(sink=1, hy=1)),
    f(140, perch(legs="legs_step")),
    f(680, perch("head_back", hx=-5, hy=-1)), f(110, perch("head_back:blink", hx=-5, hy=-1)), f(480, perch("head_back", hx=-5, hy=-1)),
    f(820, perch()), f(280, perch(sink=1)),
    f(150, perch("head_down", hx=-4, hy=3, extra=[["wing_flick", 3, 2]])),
    f(115, perch("head_down", hx=-6, hy=5, extra=[["wing_flick", 3, 1]])),
    f(110, perch("head_down", hx=-5, hy=4)),
    f(120, perch("head_down", hx=-6, hy=5, extra=[["wing_flick", 3, 2]])),
    f(160, perch("head_down", hx=-3, hy=2)), f(560, perch("head", hy=1)),
  ]},
  # Thinking: head drawn up, shifting into a contemplative tilt between slow blinks.
  "think": {"loop": True, "frames": [
    f(1100, perch("head_up", hy=-1)), f(150, perch("head_up:blink", hy=-1)), f(760, perch("head_up", hy=-1)),
    f(680, perch("head_tilt", hx=0, hy=-1)), f(150, perch("head_tilt:blink", hx=0, hy=-1)),
    f(640, perch("head_tilt", hx=0, hy=0)), f(900, perch("head_up", hy=-1)),
  ]},
  # Reading: forward-pitched posture, 4-step horizontal line tracking and carriage-return blink.
  "read": {"loop": True, "frames": [
    f(420, perch("head_down", body="body_lean", hx=0, hy=1)),
    f(620, perch("head_down", body="body_lean", hx=1, hy=1)),
    f(110, perch("head_down:blink", body="body_lean", hx=0, hy=2)),
    f(420, perch("head_down", body="body_lean", hx=0, hy=2)),
    f(640, perch("head_down", body="body_lean", hx=1, hy=2)),
  ]},
  # Searching: active forward scan alternating with an outstretched look back and head tilt.
  "search": {"loop": True, "frames": [
    f(140, perch("head", body="body_lean", hx=1, hy=-1)),
    f(440, perch("head", body="body_lean", hx=1, hy=-1)),
    f(110, perch("head_back", hx=-6, hy=-1)),
    f(380, perch("head_back", hx=-5, hy=-1)),
    f(460, perch("head_tilt", body="body_lean", hx=1, hy=-1)),
    f(110, perch("head:blink", body="body_lean", hx=1, hy=-1)),
    f(340, perch("head", body="body_lean", hx=1, hy=-1)),
  ]},
  # Editing: anticipation draw-back, forward-pitched strike, and shoulder-wing tug on the tear-back.
  "edit": {"loop": True, "frames": [
    f(150, perch("head", hx=-1, hy=-1)),
    f(75, perch("head_down", body="body_lean", hx=1, hy=3, dy=1, legs="legs_grip")),
    f(95, perch("head_down", body="body_lean", hx=1, hy=5, dy=1, legs="legs_grip")),
    f(115, perch("head_down", hx=-1, hy=2, dx=-1, extra=[["wing_flick", 2, 1]])),
    f(130, perch("head", hx=-1, hy=0, extra=[["wing_flick", 3, 2]])),
    f(210, perch()),
  ]},
  # Running a command: braced forward stance on the wire, rhythmic talon grip shifts and shoulder tension.
  "run": {"loop": True, "frames": [
    f(105, perch("head", body="body_lean", hx=1, hy=1, dy=1, legs="legs_grip", extra=[["wing_flick", 4, 2]])),
    f(105, perch("head", body="body_lean", hx=1, hy=0, legs="legs_step")),
    f(105, perch("head", body="body_lean", hx=1, hy=1, dy=1, legs="legs_grip", extra=[["wing_flick", 4, 1]])),
    f(105, perch("head", body="body_lean", hx=1, hy=0)),
    f(105, perch("head:blink", body="body_lean", hx=1, hy=1, dy=1, legs="legs_step")),
    f(140, perch("head", body="body_lean", hx=1, hy=0, legs="legs_grip")),
  ]},
  # Needs a human: the spread-wing pose, facing you. It looks at you most of the time, and between
  # looks turns its head to one side and the other, as a sunning vulture keeps an eye on its
  # surroundings; the wings settle and lift again.
  "approval": {"loop": True, "frames": [
    sun(1300, "head_front"), sun(120, "head_front:blink"), sun(900, "head_front"),
    sun(800, "head", face="right"),
    sun(500, "head_front", low=True), sun(700, "head_front"),
    sun(800, "head_back", face="left"), sun(120, "head_back:blink", face="left"),
    sun(400, "head_front", low=True),
  ]},
  # A question: the curious head tilt, held.
  "question": {"loop": True, "frames": [
    f(900, perch("head_tilt", hx=1, hy=-1)), f(120, perch("head_tilt:blink", hx=1, hy=-1)),
    f(700, perch("head_tilt", hx=1, hy=-1)), f(500, perch("head", hx=0, hy=0)),
  ]},
  # Done: anticipation dip, joyful hop with wing flash, landing squash, wing-and-leg stretch, and proud feather shake.
  "done": {"loop": False, "frames": [
    f(95, crouch(1, hy=1)),
    f(110, perch("head_up", hy=-2, dy=-3, extra=[["wing_up", 1, -7]])),
    f(95, perch("head_up", hy=-1, dy=-2, extra=[["wing_up", 1, -5]])),
    f(85, crouch(1)), f(110, perch()),
    stretch(150, 0, 4), stretch(640, -2, 5, hy=1), stretch(120, -2, 5, "head:blink", hy=1), stretch(150, -1, 4),
    f(75, perch(body="body_puff", dx=-1, extra=[["wing_flick", 2, 1]])),
    f(75, perch(body="body_puff", dx=1, extra=[["wing_flick", 2, 2]])),
    f(780, perch()),
  ]},
  # Failed: feathers up, hiss with shoulder flare, a shake; then he slumps, head hung below the breast
  # and a wing let down to the wire, and holds it. First two frames stay non-negative for TRAY "failed".
  "fail": {"loop": True, "frames": [
    f(120, perch("head_hiss", body="body_puff", hx=-1, dx=-1, extra=[["wing_flick", 2, 1]])),
    f(120, perch("head_hiss", body="body_puff", hx=-1, dx=1, extra=[["wing_flick", 2, 0]])),
    f(120, perch("head_hiss", body="body_puff", hx=-1, dx=-1, extra=[["wing_flick", 2, 1]])),
    f(200, perch("head", body="body_puff", hx=-1)),
    f(1300, slump()), f(140, slump("head_down:blink")), f(850, slump()), f(540, slump(sink=2)),
  ]},
  # Listening to the user (the chat's mic is open): head cocked toward them, small nods as they
  # speak, a blink now and then.
  "listen": {"loop": True, "frames": [
    f(700, perch("head_tilt", hx=1, hy=-1)), f(180, perch("head_tilt", hx=1, hy=0)),
    f(600, perch("head_tilt", hx=1, hy=-1)), f(120, perch("head_tilt:blink", hx=1, hy=-1)),
    f(500, perch("head_tilt", hx=1, hy=-1)), f(180, perch("head_tilt", hx=1, hy=0)),
    f(700, perch("head_tilt", hx=1, hy=-1)),
  ]},
  # Music playing: a bob on every beat (112 BPM, about 536 ms), swaying side to side, shoulder
  # wing-flicks on the off-beat and talons tapping.
  "dance": {"loop": True, "frames": [
    f(268, perch("head", hy=1, dy=1, legs="legs_grip")),
    f(268, perch("head_up", hy=-1, dy=-1, legs="legs_step", extra=[["wing_flick", 3, 1]])),
    f(268, perch("head_tilt", hx=1, dy=1, dx=1, legs="legs_grip")),
    f(268, perch("head_up", hy=-1, dy=-1, dx=1, extra=[["wing_flick", 3, 1]])),
    f(268, perch("head", hy=1, dy=1, legs="legs_grip")),
    f(268, perch("head_up", hy=-1, dy=-1, legs="legs_step", extra=[["wing_flick", 3, 1]])),
    f(268, perch("head_back", hx=-5, dy=1, dx=-1)),
    f(268, perch("head_back:blink", hx=-5, hy=-1, dy=-1, dx=-1)),
  ]},
  # Asleep: fluffed, the head turned back onto the back and drawn behind the body, so only the
  # crown shows over the shoulders; the band sits on the fluffed breast.
  "sleep": {"loop": True, "frames": [
    f(1600, tucked()), f(1600, {**tucked(), "dy": 1}),
  ]},
  # A file dropped on him: down to the wire, pick it up, toss the head back and gulp it.
  "swallow": {"loop": False, "frames": [
    f(140, perch("head_down", body="body_lean", hx=1, hy=3, dy=1)),
    f(160, perch("head_down", body="body_lean", hx=1, hy=5, dy=1)),
    f(120, perch("head_down", hx=0, hy=2)), f(200, perch("head_up", hy=-2, dy=-1)),
    f(140, perch("head_up:blink", hy=-3, dy=-1)), f(140, perch("head_up", hy=-2)),
    f(140, perch("head_up:blink", hy=-1)), f(500, perch("head")),
  ]},
  # Preen: a bout of grooming, head into the wing with feather flicks, once.
  "preen": {"loop": False, "frames": [
    f(160, perch("head_down", hx=-4, hy=3, extra=[["wing_flick", 3, 2]])),
    f(120, perch("head_down", hx=-6, hy=5, extra=[["wing_flick", 3, 1]])),
    f(110, perch("head_down", hx=-5, hy=4)),
    f(120, perch("head_down", hx=-6, hy=5, extra=[["wing_flick", 3, 2]])),
    f(110, perch("head_down", hx=-5, hy=4)),
    f(140, perch("head_down", hx=-6, hy=6, extra=[["wing_flick", 3, 1]])),
    f(110, perch("head_down", hx=-5, hy=4)),
    f(140, perch("head_down", hx=-6, hy=5)),
    f(180, perch("head_down", hx=-3, hy=2)), f(400, perch("head", hy=1)), f(300, perch()),
  ]},
  # Startled (a click): a jump, wings flung up, head high, then down again.
  "startle": {"loop": False, "frames": [
    f(80, crouch(1)),
    f(110, perch("head_up", hy=-1, dy=-3, extra=[["wing_up", 1, -8]])),
    f(160, perch("head_up", hy=-1, dy=-2, extra=[["wing_up", 0, -10]])),
    f(140, perch("head", dy=-1, extra=[["wing_up", 1, -6]])),
    f(110, crouch(1)), f(500, perch()),
  ]},
  # Sunning at dawn, seen from the side: the wing held half open and raised to the low sun, the
  # head lifted toward it, long still holds with a slow settle. Never the frontal spread of
  # `approval`: an idle bird warming up must not read as one that needs you.
  "sun": {"loop": True, "frames": [
    f(1800, perch("head_up", hy=-1, extra=[["wing_up", 2, -3]])),
    f(140, perch("head_up:blink", hy=-1, extra=[["wing_up", 2, -3]])),
    f(1400, perch("head_up", hy=-1, extra=[["wing_up", 2, -2]])),
    f(900, perch("head", hx=0, hy=0, sink=1, extra=[["wing_up", 2, -2]])),
    f(1600, perch("head_up", hy=-1, extra=[["wing_up", 2, -3]])),
  ]},
  # Threat: the display a vulture makes to keep its place on a perch or at a carcass. Feathers up,
  # the shoulders raised (mantling), the neck thrust low and forward with the bill open in a hiss,
  # a short lunge, then it settles. A dispute, never a failure: no slump, no hung head.
  "threat": {"loop": False, "frames": [
    f(120, perch("head", body="body_puff", hy=1)),
    f(90, perch("head_hiss", body="body_puff", hx=1, hy=2, extra=[["wing_flick", 3, 1]])),
    f(260, perch("head_hiss", body="body_lean", hx=1, hy=2, dy=1, legs="legs_grip", extra=[["wing_flick", 4, 0]])),
    f(90, perch("head_hiss", body="body_puff", hx=1, hy=2, extra=[["wing_flick", 3, 1]])),
    f(220, perch("head_hiss", body="body_puff", hx=1, hy=1, extra=[["wing_flick", 3, 2]])),
    f(160, perch("head", body="body_puff", hy=1)),
    f(400, perch()),
  ]},
  # Hello: he lands with a squash, bounces up stretched tall, lands again softer, then turns his
  # head to you and waves a wing.
  "hello": {"loop": False, "frames": [
    f(95, crouch(2, hy=1)),
    f(105, perch("head_up", hy=-2, dy=-3, extra=[["wing_flick", 2, 0]])),
    f(90, perch("head_up", hy=-1, dy=-4)),
    f(80, perch("head", dy=-1)),
    f(85, crouch(1)), f(120, perch()),
    f(280, perch("head_front", hx=-2, hy=-1)),
    f(180, perch("head_front", hx=-2, hy=-1, extra=[["wing_up", 1, -7]])),
    f(180, perch("head_front", hx=-2, hy=-2, extra=[["wing_up", 0, -9]])),
    f(180, perch("head_front", hx=-2, hy=-1, extra=[["wing_up", 1, -7]])),
    f(180, perch("head_front", hx=-2, hy=-2, extra=[["wing_up", 0, -9]])),
    f(240, perch("head_front", hx=-2, hy=-1)), f(120, perch("head_front:blink", hx=-2, hy=-1)),
    f(460, perch("head_front", hx=-2, hy=-1)), f(380, perch()),
  ]},
  # Gape: something is being dragged over him. Head up, bill open, waiting for it to drop in.
  "gape": {"loop": True, "frames": [
    f(500, perch("head_hiss", hx=1, hy=-2, dy=-1)), f(400, perch("head_hiss", hx=1, hy=-1)),
    f(120, perch("head_hiss:blink", hx=1, hy=-1)), f(500, perch("head_hiss", hx=1, hy=-2, dy=-1)),
  ]},
  # Flight: three articulated wingbeats (wrist-folded recovery, high open apex, deep power downstroke
  # that lifts the body a row, level sweep), then a buoyant flat glide.
  "fly": {"loop": True, "frames": [
    *[fr for _ in range(3) for fr in (
      f(65, {"dx": 0, "dy": 0, "layers": [["fly_fold", 0, 0]]}),
      f(65, {"dx": 0, "dy": 0, "layers": [["fly_up", 0, 0]]}),
      f(85, {"dx": 0, "dy": -1, "layers": [["fly_down", 0, 0]]}),
      f(55, {"dx": 0, "dy": -1, "layers": [["glide", 0, 0]]}),
    )],
    f(520, {"dx": 0, "dy": 0, "layers": [["glide", 0, 0]]}),
    f(340, {"dx": 0, "dy": 1, "layers": [["glide", 0, 0]]}),
    f(320, {"dx": 0, "dy": 0, "layers": [["glide", 0, 0]]}),
  ]},
  # Speaking aloud (unused since the local voice went; kept for a realtime voice mode): the bill
  # opens and shuts in an uneven beat, the head lifts a little on the open ones, a blink between
  # phrases.
  "speak": {"loop": True, "frames": [
    f(150, perch("head_hiss", hx=1, hy=-1)), f(110, perch("head", hx=1, hy=-1)),
    f(130, perch("head_hiss", hx=1, hy=-1)), f(170, perch("head", hx=1)),
    f(120, perch("head_hiss", hx=1)), f(140, perch("head", hx=1, hy=-1)),
    f(120, perch("head:blink", hx=1, hy=-1)), f(260, perch("head", hx=1, hy=-1)),
    f(110, perch("head_hiss", hx=1, hy=-1)), f(140, perch("head", hx=1, hy=-1)),
    f(160, perch("head_hiss", hx=1, hy=-1)), f(200, perch("head", hx=1)),
  ]},
}

# ── Emotes: a mark over the head that says the state at a glance ─────────────────
# Drawn above the head layer of whatever pose he is in; each loops on its own.
PARTS.update({
  # A thought bubble, its tail down to the head; the dots come one by one.
  "bubble": [
    ".WWWWWWW.",
    "WWWWWWWWW",
    "WWWWWWWWW",
    "WWWWWWWWW",
    ".WWWWWWW.",
    "..WW.....",
    "...W.....",
  ],
  "dot": ["K"],
  "bang": [
    "YY",
    "YY",
    "YY",
    "YY",
    "..",
    "YY",
  ],
  "ask": [
    ".CCC.",
    "C...C",
    "...C.",
    "..C..",
    "..C..",
    ".....",
    "..C..",
  ],
  # A twinkle: a diamond with a bright core, and a smaller one going out.
  "spark": [
    "..G..",
    ".GWG.",
    "GWWWG",
    ".GWG.",
    "..G..",
  ],
  "spark_small": [
    ".G.",
    "GWG",
    ".G.",
  ],
  "spark_out": [
    "G.G",
    "...",
    "G.G",
  ],
  "curse": [
    ".r.r.",
    "rrrrr",
    ".r.r.",
    "rrrrr",
    ".r.r.",
  ],
  "drop": [
    ".D.",
    ".D.",
    "DDD",
    ".D.",
  ],
  "zee": [
    "WWWW",
    "..W.",
    ".W..",
    "WWWW",
  ],
  # An eighth note.
  "note": [
    "..WW",
    "..WW",
    "..W.",
    "..W.",
    "WWW.",
    "WWW.",
  ],
})

def mark(ms, *layers, dx=0, dy=0):
    return {"ms": ms, "dx": dx, "dy": dy, "layers": [list(l) for l in layers]}

BUBBLE = ("bubble", 0, 0)
EMOTES = {
  # Thinking: the dots fill in, then hold.
  "think": {"loop": True, "frames": [
    mark(260, BUBBLE), mark(260, BUBBLE, ("dot", 2, 2)), mark(260, BUBBLE, ("dot", 2, 2), ("dot", 4, 2)),
    mark(700, BUBBLE, ("dot", 2, 2), ("dot", 4, 2), ("dot", 6, 2)),
  ]},
  # A permission: the bang hops.
  "alert": {"loop": True, "frames": [mark(420, ("bang", 0, 0)), mark(160, ("bang", 0, 0), dy=-1), mark(420, ("bang", 0, 0))]},
  # A question: the mark sways.
  "ask": {"loop": True, "frames": [mark(500, ("ask", 0, 0)), mark(500, ("ask", 0, 0), dx=1)]},
  # Done: two sparkles trade places.
  "done": {"loop": True, "frames": [
    mark(360, ("spark", 0, 2), ("spark_small", 6, 0)), mark(140, ("spark_small", 1, 3), ("spark", 5, 0)),
    mark(360, ("spark_out", 1, 3), ("spark", 5, 0)), mark(140, ("spark", 0, 2), ("spark_out", 6, 0)),
  ]},
  # Failed: a curse mark, shaking.
  "fail": {"loop": True, "frames": [mark(140, ("curse", 0, 0)), mark(140, ("curse", 0, 0), dx=1), mark(500, ("curse", 0, 0))]},
  # A usage limit: a drop of sweat runs down.
  "sweat": {"loop": True, "frames": [mark(220, ("drop", 0, 0)), mark(220, ("drop", 0, 1)), mark(220, ("drop", 0, 2)), mark(500, ("drop", 0, 2))]},
  # Music: a note drifts up and sways.
  "music": {"loop": True, "frames": [
    mark(268, ("note", 0, 4)), mark(268, ("note", 1, 3)), mark(268, ("note", 2, 2)), mark(268, ("note", 1, 1)),
  ]},
  # Asleep: a z drifts up, then another.
  "sleep": {"loop": True, "frames": [
    mark(500, ("zee", 0, 5)), mark(500, ("zee", 1, 3)), mark(500, ("zee", 2, 1), ("zee", 0, 5)), mark(500, ("zee", 1, 3)),
  ]},
}

# ── Looks: what Zeca wears for the season (crates/core/src/looks.rs picks the day) ─────────
# The looks with no season are composed of pieces, further down.
# Digits are the looks' colors: no species recolors them.
PALETTE.update({
    "1": "#3b2752", "2": "#664a8c", "3": "#f08c2e",   # witch hat: purple, its shine, the band
    "4": "#d0353c", "5": "#93222c", "6": "#f2efe8",   # Santa hat: red, its shade; fur and pompoms
    "7": "#f5c542", "8": "#e0409a",                   # party hat: gold and magenta stripes
    "9": "#f2a0b8",                                   # inside a bunny's ear
    "0": "#101016",                                   # dark lenses
})

# Each look is drawn twice: in profile ("side", on the resting head) and facing you ("front", on
# head_front), each with where its top-left sits on that head (y < 0 is above it). The other
# poses follow from where their crown and eye moved; head_back wears the profile mirrored, and in
# flight the profile sits on the small flight head. The renderer (ui/src/character/looks.ts)
# grows every head by the same rows on top, so a pose swap mid-clip keeps the hat on.
LOOKS = {
  # Halloween: a witch's hat, its tip bent back.
  "witch-hat": {"side": ((0, -5), [
    "1........",
    ".11......",
    "..121....",
    "..1221...",
    "..3333...",
    "11111111.",
  ]), "front": ((0, -5), [
    ".....1..",
    "....11..",
    "...121..",
    "..1221..",
    "..3333..",
    "11111111",
  ])},
  # Christmas: a Santa hat, the pompom hanging back.
  "santa-hat": {"side": ((0, -4), [
    "66.......",
    "665544...",
    "..544444.",
    ".6666666.",
  ]), "front": ((0, -4), [
    "......66",
    "...45566",
    "..44444.",
    "66666666",
  ])},
  # New Year: a striped party cone.
  "party-hat": {"side": ((2, -5), [
    "..6..",
    "..7..",
    ".787.",
    ".878.",
    "78787",
  ]), "front": ((1, -5), [
    "..6..",
    "..7..",
    ".787.",
    ".878.",
    "78787",
  ])},
  # Easter: a bunny's ears.
  "bunny-ears": {"side": ((1, -4), [
    "66.66.",
    "96.96.",
    "96.96.",
    ".66.66",
  ]), "front": ((0, -4), [
    ".66..66.",
    ".69..96.",
    ".69..96.",
    "..6..6..",
  ])},
  # Summer, on request: dark glasses in a gold frame.
  "sunglasses": {"side": ((1, 2), [
    "777060",
    "...00.",
  ]), "front": ((0, 2), [
    "06077060",
    ".00..00.",
  ])},
}

# ── Pieces: a hat, eyewear, a grill, a chain, composed into a look ───────────────────────
# Symbols are the pieces' colors: the species recolor letters, and the digits are the seasonal looks'.
PALETTE.update({
    "=": "#2456b8", "^": "#163a86",                   # a blue bandana and its paisley
    "@": "#16161c", "+": "#3a3a46",                   # black cloth and its lit edge
    "~": "#bdb7aa",                                   # white cloth in the shade
    "%": "#b8892a", "*": "#fff1a8",                   # gold in the shade, and its glint
    "!": "#7a1520",                                   # red cloth in the shade
    "(": "#8a5a2b", ")": "#b07a40", "_": "#4a2e14",   # felt: brown, its lit crown, the band
    "&": "#d9a877",                                   # a plaster
    "|": "#d4d7de", "'": "#8c909a",                   # chrome and its shade
    "#": "#4a2f18", ":": "#7a5230",                   # locks, and the strands the light catches
})

# A piece is drawn like a look: in profile on the resting head and facing you on head_front, each
# with where its top-left sits on that head.
HATS = {
  "bandana-back": {"side": ((0, -2), [
      "...===....",
      "..=6==^...",
      ".==^=6==..",
      "=^=====...",
      "^=........",
      "=^........",
      ".=........",
    ]), "front": ((0, -2), [
      "..====..",
      ".=6==6=.",
      "==^==^==",
      "^======^",
    ])},
  "bandana-knot": {"side": ((0, -3), [
      "........4.",
      "...444.4..",
      ".4464644..",
      "44444!!...",
      "!!!!!.....",
    ]), "front": ((0, -3), [
      "..4..4..",
      "...44...",
      ".44!!44.",
      "46444464",
      "!!!!!!!!",
    ])},
  # The seam over the crown, the flaps by the eyes and the tail down the back.
  "durag": {"side": ((0, -1), [
      "...666....",
      ".66~666...",
      "6666666~..",
      "6~........",
      "~6........",
      "6~........",
      ".6~.......",
      ".~6.......",
      "..~6......",
    ]), "front": ((0, -1), [
      "..6~~6..",
      ".66~~66.",
      "666~~666",
      "~......~",
      "~......~",
    ])},
  "fitted": {"side": ((0, -2), [
      "..++++.....",
      ".+@@@@@+...",
      "+@@@@@66@..",
      "@@@@@@@0000",
    ]), "front": ((0, -2), [
      "..++++..",
      ".+@66@+.",
      "+@@@@@@+",
      "00000000",
    ])},
  "headphones": {"side": ((1, -2), [
      "..|||...",
      ".|...|..",
      ".|...|..",
      "||'.....",
      "|'|.....",
      "||'.....",
    ]), "front": ((0, -2), [
      "..||||..",
      ".|....|.",
      "|'....'|",
      "||....||",
      "|'....'|",
    ])},
  "crown": {"side": ((2, -5), [
      "*.....",
      "7.*.*.",
      "7.7.7.",
      "77777.",
      "74747.",
      "%%%%%.",
    ]), "front": ((1, -4), [
      "*..*..*",
      "7..7..7",
      "7777777",
      "7477747",
      "%%%%%%%",
    ])},
  # A rounded crown over a soft brim that turns down all around: a bucket, not a beanie.
  "bucket": {"side": ((0, -4), [
      "...444....",
      "..44444...",
      "..!!!!!...",
      ".4444444..",
      "4!.....!4.",
    ]), "front": ((0, -4), [
      "..4444..",
      ".444444.",
      ".!!!!!!.",
      "44444444",
      "4!....!4",
    ])},
  "mountain": {"side": ((0, -5), [
      "...)))....",
      "..)((()...",
      "..(((((...",
      "..(((((...",
      "..(___(...",
      "(((((((((.",
      "(.......(.",
    ]), "front": ((0, -5), [
      "..))))..",
      ".)(((().",
      ".((((((.",
      ".((((((.",
      ".(____(.",
      "((((((((",
      "(......(",
    ])},
  "headband": {"side": ((1, 0), [
      "..~~~.",
      "666666",
    ]), "front": ((0, 0), [
      "..~~~~..",
      "~666666~",
    ])},
  # Locks: rope roots on a lumpy crown, then separate ropes down the nape and by the face, each
  # twisted (dark and lit cells along it) and ending in a gold cuff, past the jaw. A look may run
  # below a head's last row: the renderer grows the grid down.
  "dreads": {"side": ((0, -2), [
      "..#.#.#...",
      ".:#:#:#:..",
      "#:#:#:#:#.",
      "#:#:#:#:..",
      "#.#.#.....",
      "#.#.:.....",
      ":.#.#.....",
      "#.:.7.....",
      "#.#.......",
      ":.7.......",
      "7.........",
    ]), "front": ((0, -2), [
      ".:#..#:.",
      "#:#::#:#",
      "#:#..#:#",
      "#:....:#",
      "#......#",
      "#......#",
      ":......:",
      "#......#",
      "#......#",
      "7......7",
    ])},
}

# Eyewear and face marks. Facing you, the eyes sit at the face's edges (x 1 and 6) with the bill
# between them, and the front of each piece is drawn around them.
EYES = {
  "locs": {"side": ((2, 2), [
      "000*0",
    ]), "front": ((0, 2), [
      "0*0000*0",
    ])},
  "white-frames": {"side": ((2, 1), [
      "...666",
      "66600*",
      "...666",
    ]), "front": ((0, 1), [
      "666..666",
      "6*0660*6",
      "666..666",
    ])},
  "shutter": {"side": ((1, 1), [
      "...6666",
      "6660006",
      "...6666",
    ]), "front": ((0, 1), [
      "66666666",
      "00066000",
      "666..666",
    ])},
  "patch": {"side": ((1, 0), [
      "..%%%..",
      ".%...%.",
      "....@@.",
      "....@@.",
    ]), "front": ((0, 0), [
      "..%%%%..",
      ".%....%.",
      "%....@@@",
      ".....@@@",
    ])},
  "plaster": {"side": ((3, 3), [
      "&&&",
    ]), "front": ((5, 3), [
      "&&",
    ])},
}

# Two gold cells on the lower beak, placed per pose: the beak moves more than the crown (in the
# hiss they read as gold teeth in the open beak; in flight they sit on the small flight head).
GRILL = {
  "head": [(6, 4), (7, 4)],
  "head_hiss": [(6, 4), (7, 4)],
  "head_tilt": [(7, 4), (8, 4)],
  "head_down": [(6, 5), (7, 5)],
  "head_up": [(7, 2), (7, 3)],
  "fly": [(21, 6), (22, 6)],
  "head_front": [(3, 4), (4, 4)],
}

# Worn on the neck, hanging from the agent's band: per view (`side` on the perched body, `front` on
# the sunning pose), the strand's top-left from the band and its rows, then the pendant's top-left
# from the strand and its rows (None: a chain with no pendant). Nothing in flight.
NECK = {
  "chain": {
    "side": ((0, 1), ["7..", ".7.", ".7.", ".%."], (0, 4), ["777", "7*7", "%7%"]),
    "front": ((-2, 1), ["7....7", ".7..7.", "..77.."], (1, 3), ["7**7", "%77%"]),
  },
  "cross": {
    "side": ((0, 1), ["%..", ".%.", ".%."], (0, 3), [".7.", "7*7", ".7.", ".%."]),
    "front": ((-2, 1), ["%....%", ".%..%.", "..%%.."], (1, 3), [".*7.", "7777", ".77.", ".%7."]),
  },
  "rope": {
    "side": ((0, 1), ["7%.", "%7.", ".7%", ".%7", ".7%", "7%."], None, None),
    "front": ((-2, 1), ["7%..%7", "%7..7%", ".%7%7.", "..7%.."], None, None),
  },
  # The clock hangs a link higher than the medallion: its bottom row would leave the narrowest
  # chests (the Egyptian and palm-nut vultures) at rest.
  "clock": {
    "side": ((0, 1), ["7..", ".7."], (0, 2), ["777", "767", "7@7", "767", "777"]),
    "front": ((-2, 1), ["%....%", ".%..%."], (0, 2), [".7777.", "766667", "76@667", "76@@67", "766667", ".7777."]),
  },
  "chrome": {
    "side": ((0, 1), ["|'.", ".|'", ".'|"], (0, 3), ["|||", "|'|", "|||"]),
    "front": ((-2, 1), ["|'..'|", ".|'.|.", "..||.."], (0, 3), ["||||", "|''|", "||||"]),
  },
  "stack": {
    "side": ((0, 1), ["7%.", "%7%", "7%7", ".7%"], (0, 4), ["777", "7*7", "%7%"]),
    "front": ((-2, 1), ["7%..%7", "%7%%7%", ".7%%7."], (0, 3), ["%7777%", ".7**7.", "..%%.."]),
  },
}

# An outfit is one line: its pieces, and the label the settings show. The ids are the setting's
# values (crates/core/src/looks.rs), so they never change.
OUTFITS = [
 dict(id="west-coast", label="West coast bandana", hat="bandana-back", eyes="locs",
      notes="A blue paisley bandana tied at the back, its tails down the nape, and wraparound shades."),
 dict(id="fitted-cap", label="Fitted cap", hat="fitted", eyes="locs",
      notes="A black fitted cap, brim forward, a white wordmark across the front, and wraparound shades."),
 dict(id="mountain-hat", label="Mountain hat", hat="mountain",
      notes="The tall felt hat with a dented crown, a dark band and a wide brim."),
 dict(id="headband", label="Headband", hat="headband", eyes="plaster",
      notes="A white headband and a plaster under one eye."),
 dict(id="dreads", label="Dreads and grill", hat="dreads", grill=True,
      notes="Locks down the nape and framing the face, and a gold grill."),
 dict(id="front-knot", label="Red bandana, front knot", hat="bandana-knot", neck="cross",
      notes="A red bandana knotted at the forehead with its ends up, and a gold cross on a thin chain."),
 dict(id="durag", label="Durag and grill", hat="durag", grill=True, neck="chain",
      notes="A white silk durag with its tail down the back, a gold grill, a chain with a medallion."),
 dict(id="crown", label="Crown and chain", hat="crown", neck="chain",
      notes="A gold crown with red stones, a little tilted, and a chain with a medallion."),
 dict(id="bucket-hat", label="Bucket hat and rope", hat="bucket", neck="rope",
      notes="A red bucket hat with a soft brim, and a thick gold rope chain."),
 dict(id="clock-chain", label="Clock chain", eyes="white-frames", neck="clock",
      notes="Big white-framed shades and a clock on a chain, swinging when he dances."),
 dict(id="headphones", label="Headphones", hat="headphones", neck="chain",
      notes="Big silver headphones, the cup over the ear, and a gold chain."),
 dict(id="shutter-shades", label="Shutter shades", eyes="shutter", neck="chain",
      notes="White slatted shades and a medallion."),
 dict(id="chrome-chain", label="Chrome chain", neck="chrome",
      notes="A thick chrome chain with a big square medallion."),
 dict(id="eye-patch", label="Eye patch and chains", eyes="patch", neck="stack",
      notes="An eye patch with a gold strap, and a stack of gold chains."),
]

# Where each profile pose's crown and eye sit, from the resting head's.
POSE_SHIFT = {"head": (0, 0), "head_hiss": (0, 0), "head_down": (-1, 1), "head_up": (-1, 1), "head_tilt": (1, 0)}
# The flight head (_with_head) puts the resting head's crown 15 cells right and 3 down.
FLY_SHIFT = (15, 3)
HEAD_W = len(PARTS["head"][0])
# The tallest look (the witch hat's rows over the head): every head grows by this much at most.
RISE = 5

def stamp(*pieces):
    """Pieces (x, y, rows) on one grid, the later ones over the earlier: its top-left and rows."""
    cells = {(x + i, y + j): c for x, y, rows in pieces for j, r in enumerate(rows) for i, c in enumerate(r) if c != "."}
    x0, y0 = min(x for x, _ in cells), min(y for _, y in cells)
    w, h = max(x for x, _ in cells) - x0 + 1, max(y for _, y in cells) - y0 + 1
    grid = [["."] * w for _ in range(h)]
    for (x, y), c in cells.items():
        grid[y - y0][x - x0] = c
    return x0, y0, ["".join(r) for r in grid]

def outfit(o):
    """An outfit as a look: one grid per pose (the grill moves with the beak, not with the crown),
    the hat first, the eyewear over it, the grill last. The neck piece goes out as drawn: the
    renderer hangs it from the band of each frame."""
    pieces = [p for p in (HATS.get(o.get("hat")), EYES.get(o.get("eyes"))) if p]
    grill = lambda pose: [(x, y, ["7"]) for x, y in GRILL[pose]] if o.get("grill") else []
    parts, on = {}, {}
    # Only a chain: nothing on any head, so no pose wears a grid (stamp() needs cells).
    if pieces or o.get("grill"):
        for pose, (dx, dy) in {**POSE_SHIFT, "fly": FLY_SHIFT}.items():
            # The renderer clamps a look's x at 0 as one grid, which would carry the grill off the beak
            # on a leaning head: clamp each piece instead. The grill is placed on each pose's beak.
            placed = [(max(0, x + dx), y + dy, rows) for (x, y), rows in (p["side"] for p in pieces)]
            x, y, parts[pose] = stamp(*placed, *grill(pose))
            on[pose] = [pose, x, y]
        _, hx, hy = on["head"]
        parts["back"] = mirror(parts["head"])
        on["head_back"] = ["back", HEAD_W - hx - len(parts["head"][0]), hy]
        placed = [(x, y, rows) for (x, y), rows in (p["front"] for p in pieces)]
        x, y, parts["front"] = stamp(*placed, *grill("head_front"))
        on["head_front"] = ["front", x, y]
    look = {"parts": parts, "on": on}
    if o.get("neck"):
        look["neck"] = {view: {"at": at, "strand": strand, "pat": pat, "pendant": pendant}
                        for view, (at, strand, pat, pendant) in NECK[o["neck"]].items()}
    return look

def looks():
    """The looks as the renderer reads them: parts, and where each pose wears one. A seasonal look
    is one profile grid placed per pose; an outfit's pieces are stamped into a grid per pose."""
    out = {}
    for name, look in LOOKS.items():
        (sx, sy), side = look["side"]
        (fx, fy), front = look["front"]
        # The renderer drops cells left of the grid: a leaning head slides the hat a cell forward instead.
        on = {pose: ["side", max(0, sx + dx), sy + dy] for pose, (dx, dy) in POSE_SHIFT.items()}
        on["head_front"] = ["front", fx, fy]
        on["head_back"] = ["back", HEAD_W - sx - max(map(len, side)), sy]
        on["fly"] = ["side", sx + FLY_SHIFT[0], sy + FLY_SHIFT[1]]
        out[name] = {"parts": {"side": side, "front": front, "back": mirror(side)}, "on": on}
    for o in OUTFITS:
        out[o["id"]] = outfit(o)
    return out

def dress(parts, look, clips=CLIPS):
    """Zeca's parts and clips wearing `look`, as ui/src/character/looks.ts dresses them; the review
    sheet's copy. Every head grows on top and its layers move up as much (a look that runs past its
    last row grows the grid down, which moves nothing); what hangs from the neck
    is a layer under the band (the agent's mark stays whole) in every frame that has one. The
    species' eye shift is left out on purpose: the sheet is Zeca's, where it is zero."""
    out, lift = dict(parts), {}
    # The sleeping head is turned back under the feathers: it wears what covers the crown (a hat, a
    # bandana, locks, headphones), never what sits on the face, hidden in the feathers.
    sleeping = "head_back" if look["on"].get("head_back", ("", 0, 0))[2] < 0 else None
    heads = [n for n in parts if n.startswith("head") or n == "sleep_head"]
    fly = [n for n in parts if n in ("fly_fold", "fly_up", "glide", "fly_down")]
    pad = lambda poses: max([0] + [-at[2] for pose, at in look["on"].items() if pose in poses])
    for names, poses in ((heads, set(look["on"]) - {"fly"}), (fly, {"fly"})):
        grow = pad(poses)
        for n in names:
            pose = "fly" if n in fly else sleeping if n == "sleep_head" else max((p for p in poses if n.startswith(p)), key=len, default=None)
            w = max(len(r) for r in parts[n])
            grid = [list("." * w) for _ in range(grow)] + [list(r.ljust(w, ".")) for r in parts[n]]
            if pose and pose in look["on"]:
                part, x, y = look["on"][pose]
                x += (w - 37) // 2 if pose == "fly" else 0
                for j, row in enumerate(look["parts"][part]):
                    for i, c in enumerate(row):
                        # A pose whose crown moved left may push a brim's edge off the grid.
                        if c == "." or x + i < 0 or y + grow + j < 0:
                            continue
                        # Locks hang past the jaw: the grid grows down, which moves no layer.
                        grid.extend([] for _ in range(y + grow + j + 1 - len(grid)))
                        line = grid[y + grow + j]
                        line.extend("." * (x + i + 1 - len(line)))
                        line[x + i] = c
            out[n], lift[n] = ["".join(r) for r in grid], grow
    neck = look.get("neck", {})
    for view, n in neck.items():
        out["strand_" + view] = n["strand"]
        if n["pendant"]:
            out["pendant_" + view] = n["pendant"]
    def frame(fr):
        layers = [[p, x, y - lift.get(p, 0)] for p, x, y in fr["layers"]]
        band = next((i for i, (p, _, _) in enumerate(layers) if p == "band"), None)
        if neck and band is not None:
            view = "front" if any(p.startswith("sunning") for p, _, _ in layers) else "side"
            n, (_, bx, by) = neck[view], layers[band]
            x, y = bx + n["at"][0], by + n["at"][1]
            worn = [["strand_" + view, x, y]]
            if n["pendant"]:
                # The pendant lags a cell behind a forward sway; the chest holds it on the way back.
                worn.append(["pendant_" + view, x + n["pat"][0] - (1 if fr["dx"] > 0 else 0), y + n["pat"][1]])
            layers[band:band] = worn
        return {**fr, "layers": layers}
    return out, {name: {**clip, "frames": [frame(fr) for fr in clip["frames"]]} for name, clip in clips.items()}

def build(out_json):
    # A letter outside the palette is drawn as a hole, silently: fail here instead. Every piece is
    # checked, worn by an outfit today or not.
    pieces = [(f"{kind}:{n}:{view}", p[view][1]) for kind, table in (("hat", HATS), ("eyes", EYES)) for n, p in table.items() for view in ("side", "front")]
    pieces += [(f"neck:{n}:{view}", rows) for n, p in NECK.items() for view, (_, strand, _, pendant) in p.items() for rows in (strand, pendant) if rows]
    for name, grid in [*PARTS.items(), *pieces, *((f"{n}:{p}", g) for n, l in looks().items() for p, g in l["parts"].items())]:
        for c in {c for row in grid for c in row} - {"."} - set(PALETTE):
            raise SystemExit(f"part {name!r} uses {c!r}, which is not in PALETTE")
    # The heads grow by the tallest look's rows: a taller one would push the mark over his head off the card.
    for name, look in looks().items():
        rise = max((-y for _, _, y in look["on"].values()), default=0)
        if rise > RISE:
            raise SystemExit(f"look {name!r} rises {rise} rows over the head; {RISE} is the most")
    json.dump({"palette": PALETTE, "parts": PARTS, "bare": BARE, "clips": CLIPS, "emotes": EMOTES, "looks": looks()},
              open(out_json, "w"), separators=(",", ":"))

def looks_sheet(out_png):
    """Every look on a few clips that show each pose: resting, looking back, reading, the
    approval's front head, and in flight."""
    rows = {}
    for name, look in looks().items():
        parts, clips = dress(PARTS, look)
        for clip in ("idle", "read", "question", "approval", "fly"):
            rows[f"{name}:{clip}"] = (parts, clips[clip]["frames"][:8])
    _strip(out_png, rows)

# ── Review sheet: every clip as a strip of frames ───────────────────────────────
def sheet(out_png):
    _strip(out_png, {name: (PARTS, clip["frames"]) for name, clip in CLIPS.items()})

def _strip(out_png, rows, scale=6, cw=40, ch=30, ox=6, oy=6):
    """One row per entry, its frames side by side, on a wire (flight has none)."""
    import struct, zlib
    rgb = {k: tuple(int(v[i:i+2], 16) for i in (1, 3, 5)) for k, v in PALETTE.items()}
    maxf = max(len(frames) for _, frames in rows.values())
    W, H = maxf * cw, len(rows) * ch
    img = [[(0, 0, 0)] * W for _ in range(H)]
    for ci, (name, (parts, frames)) in enumerate(rows.items()):
        for fi, fr in enumerate(frames):
            bx, by = fi * cw + ox + fr["dx"], ci * ch + oy + fr["dy"]
            if not name.endswith("fly"):
                for x in range(fi * cw, fi * cw + cw - 1):
                    img[ci * ch + oy + 20][x] = rgb["-"]
            for part, px, py in fr["layers"]:
                for y, row in enumerate(parts[part]):
                    for x, c in enumerate(row):
                        if c in rgb and c != ".":
                            X, Y = bx + px + x, by + py + y
                            if 0 <= X < W and 0 <= Y < H:
                                img[Y][X] = rgb[c]
    big = []
    for row in img:
        line = b"".join(bytes(px) * scale for px in row)
        big.extend([b"\0" + line] * scale)
    chunk = lambda k, d: struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))
    open(out_png, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", W * scale, H * scale, 8, 2, 0, 0, 0))
                              + chunk(b"IDAT", zlib.compress(b"".join(big), 6)) + chunk(b"IEND", b""))
    print(out_png, list(rows))

# ── Tray icon: a few frames per state, for the panel (app/src/tray.rs picks them by core's
# Attention). Three sizes, each drawn pixel for pixel, so the panel picks the one it shows and
# nothing is scaled: 22 px (Plasma's default panel), 24 and 32. At 32 he is the island's own
# frame; at 22 and 24 a smaller Zeca drawn for them. Every state but idle wears a round badge with
# a dark glyph: busy dots on white (the island has no working color: cyan there means a question),
# a bang on its warning amber, a check on green, a cross on red. A light rim keeps the black
# vulture visible on a dark panel.
TRAY_SIZES = (22, 24, 32)
TRAY_RIM = (226, 227, 232, 150)
# The badges, "o" the fill, "x" the glyph (tray_badge swaps them). 12 x 12 with 2 px strokes at
# 32 px (a desktop that only has that size scales it down); 9 x 9 with 1 px strokes below.
_DISC = {
    12: [
        "....KKKK....",
        "..KKooooKK..",
        ".KooooooooK.",
        ".KooooooooK.",
        "KooooooooooK",
        "KooooooooooK",
        "KooooooooooK",
        "KooooooooooK",
        ".KooooooooK.",
        ".KooooooooK.",
        "..KKooooKK..",
        "....KKKK....",
    ],
    9: [
        "...KKK...",
        ".KKoooKK.",
        ".KoooooK.",
        "KoooooooK",
        "KoooooooK",
        "KoooooooK",
        ".KoooooK.",
        ".KKoooKK.",
        "...KKK...",
    ],
}
# disc -> glyph -> (first row, rows), drawn over the disc.
_GLYPHS = {
    12: {
        "dots": (5, ["..xx.xx.xx..",
                     "..xx.xx.xx.."]),
        "dots2": (5, ["..xx.xx.....",
                      "..xx.xx....."]),
        "bang": (2, [".....xx.....",
                     ".....xx.....",
                     ".....xx.....",
                     ".....xx.....",
                     ".....xx.....",
                     "............",
                     ".....xx.....",
                     ".....xx....."]),
        "check": (3, ["........xx..",
                      ".......xx...",
                      "..xx..xx....",
                      "...xxxx.....",
                      "....xx......"]),
        "cross": (2, ["..xx....xx..",
                      "...xx..xx...",
                      "....xxxx....",
                      ".....xx.....",
                      ".....xx.....",
                      "....xxxx....",
                      "...xx..xx...",
                      "..xx....xx.."]),
    },
    9: {
        "dots": (4, ["..x.x.x.."]),
        "dots2": (4, ["..x.x...."]),
        "bang": (2, ["....x....",
                     "....x....",
                     "....x....",
                     ".........",
                     "....x...."]),
        "check": (2, ["......x..",
                      ".....x...",
                      "..x.x....",
                      "...x....."]),
        "cross": (2, ["..x...x..",
                      "...x.x...",
                      "....x....",
                      "...x.x...",
                      "..x...x.."]),
    },
}

def tray_badge(disc, fill, glyph, ink="E", edge="K"):
    top, marks = _GLYPHS[disc][glyph]
    rows = [list(r) for r in _DISC[disc]]
    for y, line in enumerate(marks):
        for x, c in enumerate(line):
            if c == "x":
                rows[top + y][x] = "x"
    swap = {"o": fill, "x": ink, "K": edge}
    return ["".join(swap.get(c, c) for c in r) for r in rows]

# The small Zeca, for 22 and 24 px: perched facing right (band at the neck, feet on the wire), his
# head lowered as he works, puffed up and hissing as it fails, and wings spread (front on) when he
# needs you.
TRAY_SMALL = {
    "perch": [
        "...KBBK.........",
        "..KiisBK..hhh...",
        ".KisbbbBKhHHEeP.",
        ".isbsbbbBHwHHNPp",
        "KisbbbbBdwHHwPPp",
        "isbsbbBdAAw...p.",
        "ibsbbBdbbbB.....",
        "BbsbBdbbbBB.....",
        "BBbsBsbbBBK.....",
        ".BBbBbsbBB......",
        ".KBBsBsBBK......",
        "KBBKBBBBK.......",
        "BK...L.L........",
        ".....LlLl.......",
    ],
    "perch_down": [
        "...KBBK.........",
        "..KiisBK........",
        ".KisbbbBK.......",
        ".isbsbbbBK......",
        "KisbbbbBdBhhh...",
        "isbsbbBdAhHHEe..",
        "ibsbbBdbbHwHHNP.",
        "BbsbBdbbbwHHPPp.",
        "BBbsBsbbBBwPPp..",
        ".BBbBbsbBB...p..",
        ".KBBsBsBBK......",
        "KBBKBBBBK.......",
        "BK...L.L........",
        ".....LlLl.......",
    ],
    "puff": [
        "...KBBBK........",
        "..KiisbBK.hhh...",
        ".KisbbbbBhHHEeP.",
        ".isbsbbbBHwHHNPp",
        "KisbbbbbBwHHRR.p",
        "isbsbbbBdAwPPp..",
        "ibsbbbBdbbB.....",
        "BbsbbBdbbbBB....",
        "BBbsbBsbbBBK....",
        ".BBbsBbsbBB.....",
        ".KBBbBsBBBK.....",
        "KBBKBBBBBK......",
        "BK...L.L........",
        ".....LlLl.......",
    ],
    "spread": [
        ".........hhh.........",
        "........hEHEh........",
        "........HHPHH........",
        ".KBBK....wpw....KBBK.",
        "KBiisBB.BAAB.BBsiiBK.",
        "WBbsbsbdBbbBdbsbsbBW.",
        "WvBbsbbdBbbBdbbsbBvW.",
        "WWvBbbbbBbbBbbbbBvWW.",
        "KWvWvBBBBbbBBBBvWvWK.",
        ".KvWKvK.KbbK.KvKWvK..",
        "..KK.KK..KK..KK.KK...",
        ".........L.L.........",
    ],
}
TRAY_SMALL["perch:blink"] = blink(TRAY_SMALL["perch"])

def _composite(fr, ox=0, oy=0):
    """An island frame as one grid of palette keys, its top-left at (ox, oy) of the frame."""
    cells = {}
    for part, px, py in fr["layers"]:
        for y, row in enumerate(PARTS[part]):
            for x, c in enumerate(row):
                if c != ".":
                    cells[(fr["dx"] + px + x - ox, fr["dy"] + py + y - oy)] = c
    assert min(x for x, _ in cells) >= 0 and min(y for _, y in cells) >= 0
    w = max(x for x, _ in cells) + 1
    h = max(y for _, y in cells) + 1
    return ["".join(cells.get((x, y), ".") for x in range(w)) for y in range(h)]

def _big(clip, *frames, origin=(0, 0)):
    return [_composite(CLIPS[clip]["frames"][n], *origin) for n in frames]

# state -> per size: (the bird's frames, where he sits), then the badge on each frame or None.
# The badge sits in the top right corner; every bird sits a little left of center for it, idle
# too, so a change of state does not shift him. Needs you is the loudest: spread wings, and a
# badge that flashes dark.
def _tray_spread(low):
    """The 32 px needs-you frame as it was drawn before the island's pose grew 48 cells wide: the
    narrow spread drawing, its wings settled on the second frame, the front head with them."""
    wings = _droop(TRAY_SUNNING) if low else TRAY_SUNNING
    layers = [(wings, 0, 6), (PARTS["band"], 15, 6), (PARTS["head_front"], 12, 0 + low), (PARTS["legs_front"], 14, 16)]
    cells = {(x + i, y + j): c for rows, x, y in layers for j, r in enumerate(rows) for i, c in enumerate(r) if c != "."}
    w, h = max(x for x, _ in cells) + 1, max(y for _, y in cells) + 1
    return ["".join(cells.get((x, y), ".") for x in range(w)) for y in range(h)]

_S = TRAY_SMALL
TRAY = {
    "idle": ({32: (_big("idle", 0, 1), (2, 11)),
              24: ([_S["perch"], _S["perch:blink"]], (1, 10)),
              22: ([_S["perch"], _S["perch:blink"]], (1, 8))},
             None),
    "working": ({32: (_big("edit", 0, 2), (1, 10)),
                 24: ([_S["perch"], _S["perch_down"]], (1, 10)),
                 22: ([_S["perch"], _S["perch_down"]], (1, 8))},
                [("W", "dots"), ("W", "dots2")]),
    "needs-you": ({32: ([_tray_spread(0), _tray_spread(1)], (-1, 13)),
                   24: ([_S["spread"], _S["spread"]], (1, 12)),
                   22: ([_S["spread"], _S["spread"]], (0, 10))},
                  [("Y", "bang"), ("E", "bang", "Y", "Y")]),
    "done": ({32: (_big("idle", 0, 0), (1, 11)),
              24: ([_S["perch"], _S["perch"]], (1, 10)),
              22: ([_S["perch"], _S["perch"]], (1, 8))},
             [("G", "check"), ("G", "check")]),
    "failed": ({32: (_big("fail", 0, 1), (2, 11)),
                24: ([_S["puff"], _S["puff"]], (1, 10)),
                22: ([_S["puff"], _S["puff"]], (1, 8))},
               [("r", "cross"), ("r", "cross")]),
}

def tray_frame(state, size, n):
    """One frame as rows of RGBA, rim included."""
    rgb = {k: tuple(int(v[i:i+2], 16) for i in (1, 3, 5)) for k, v in PALETTE.items()}
    sizes, badges = TRAY[state]
    frames, (bx, by) = sizes[size]
    img = [[None] * size for _ in range(size)]
    def put(rows, X0, Y0):
        for y, row in enumerate(rows):
            for x, c in enumerate(row):
                X, Y = X0 + x, Y0 + y
                if c != "." and 0 <= X < size and 0 <= Y < size:
                    img[Y][X] = (*rgb[c], 255)
    put(frames[n], bx, by)
    if badges:
        disc = 12 if size >= 32 else 9
        put(tray_badge(disc, *badges[n]), size - disc, 0)
    return [[img[y][x] or (TRAY_RIM if any(
        0 <= x + dx < size and 0 <= y + dy < size and img[y + dy][x + dx]
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))) else (0, 0, 0, 0))
        for x in range(size)] for y in range(size)]

def tray(out_dir):
    for size in TRAY_SIZES:
        (out_dir / str(size)).mkdir(parents=True, exist_ok=True)
        for state in TRAY:
            for n in range(2):
                _png_rgba(out_dir / str(size) / f"{state}-{n}.png", tray_frame(state, size, n))
    print(out_dir, TRAY_SIZES, list(TRAY))

def _png_rgba(path, rows):
    import struct, zlib
    h, w = len(rows), len(rows[0])
    raw = b"".join(b"\0" + b"".join(bytes(px) for px in row) for row in rows)
    chunk = lambda k, d: struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))

if __name__ == "__main__":
    build(ROOT / "ui/src/character/zeca/zeca.json")
    sheet(ROOT / "design/mascots/zeca/clips.png")
    looks_sheet(ROOT / "design/mascots/zeca/looks.png")
    tray(ROOT / "app/icons/tray")
